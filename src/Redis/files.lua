local fileBudget = 'active:files'
local fileReadBudget = 'limit:file-download'
local filePending = 'file:pending'
local fileSlots = {'file:1','file:2'}
local fileGlobalLimit = 64 * 1024 * 1024
local fileRecipientReadLimit = 16 * 1024 * 1024
local fileGlobalReadLimit = 192 * 1024 * 1024
local fileMemoryCeiling = 640 * 1024 * 1024
local fileAttemptLimit = 32

local function fileChargeField(sessionId, fileId)
  return sessionId .. ':' .. fileId
end

local function releaseSessionFiles(key, sessionId)
  for _,raw in ipairs(redis.call('HMGET',key,filePending,unpack(fileSlots))) do
    if raw then
      local valid,record = pcall(cjson.decode,raw)
      if valid and type(record) == 'table' and type(record.id) == 'string' then
        redis.call('HDEL',fileBudget,fileChargeField(sessionId,record.id))
      end
    end
  end
end

local function fileHeadroom(size)
  local memory = redis.call('INFO','memory')
  local used = tonumber(string.match(memory,'used_memory:(%d+)'))
  local limit = tonumber(string.match(memory,'maxmemory:(%d+)'))
  if not used or not limit then return false end
  -- Keep at least one-sixth of configured memory available to Redis and text traffic.
  local ceiling = limit > 0 and math.min(fileMemoryCeiling,math.floor(limit * 5 / 6)) or fileMemoryCeiling
  return used + size <= ceiling
end

local function canReserveFile(size)
  local reserved = 0
  -- The room limit bounds this hash to at most three fields per session.
  for _,bytes in ipairs(redis.call('HVALS',fileBudget)) do
    reserved = reserved + tonumber(bytes)
  end
  return reserved + size <= fileGlobalLimit and fileHeadroom(size)
end

local function admitFileRead(key, role, size, deadline, now)
  local field = 'file:read:'..role
  local recipient = tonumber(redis.call('HGET',key,field) or '0') + size
  local aggregate = tonumber(redis.call('GET',fileReadBudget) or '0') + size
  if recipient > fileRecipientReadLimit or aggregate > fileGlobalReadLimit then return false end
  local boundary = (math.floor(now / 60) + 1) * 60
  redis.call('SET',fileReadBudget,aggregate,'EXAT',boundary)
  redis.call('HSETEX',key,'EXAT',math.min(deadline,boundary),'FIELDS',1,field,recipient)
  return true
end

local function fileRecipients(key, members, roleNames)
  local recipients = {}
  for i,member in ipairs(members) do
    if member then
      local name = roleNames[i]
      if redis.call('HEXISTS',key,'file:capability:'..name) ~= 1 then return nil end
      recipients[name] = true
    end
  end
  return recipients
end

local function fileDescriptors(key)
  local files = {}
  for _,raw in ipairs(redis.call('HMGET',key,unpack(fileSlots))) do
    if raw then files[#files+1] = cjson.decode(raw) end
  end
  return files
end

local function publicFile(file)
  return {id=file.id, role=file.role, index=file.index, size=file.size}
end

local function runFiles(op, key, sessionId, deadline, now, role, roleNames, members, protected, fileId, size, bytes)
  if op == 'file-capability' then
    redis.call('HSET',key,'file:capability:'..role,1)
    return {200}
  end

  local pendingRaw = redis.call('HGET',key,filePending)
  local pending = pendingRaw and cjson.decode(pendingRaw)
  if pending and pending.deadline <= now then pending = nil end
  local files = fileDescriptors(key)
  if op == 'file-cancel' then
    for _,file in ipairs(files) do
      if file.id == fileId and file.role == role then return {409} end
    end
    if not pending or pending.id ~= fileId or pending.role ~= role then return {404} end
    redis.call('HDEL',key,filePending)
    redis.call('HDEL',fileBudget,fileChargeField(sessionId,fileId))
    return {200}
  end

  if op == 'file-read' then
    for _,file in ipairs(files) do
      if file.id == fileId and file.recipients[role] then
        if not admitFileRead(key,role,file.size,deadline,now) then return {429} end
        local value = redis.call('HGET',key,'file:data:'..fileId)
        if value and #value == file.size then return {200,value,deadline} end
      end
    end
    return {404}
  end

  local recipients = fileRecipients(key,members,roleNames)
  if op == 'file-list' then
    local visible = {}
    for _,file in ipairs(files) do
      if file.role == role or file.recipients[role] then
        visible[#visible+1] = cjson.encode(publicFile(file))
      end
    end
    -- Encoding the individual objects keeps the empty list a JSON array with Redis cjson.
    return {200,'{"ready":'..tostring(recipients ~= nil)..',"role":'..cjson.encode(role)..
      ',"busy":'..tostring(not not pending)..',"files":['..table.concat(visible,',')..
      '],"remaining":'..(#fileSlots - #files)..'}'}
  end

  if op == 'file-reserve' then
    if not recipients or pending or #files == #fileSlots then return {409} end
    if not size or size < 1 or size % 1 ~= 0 or size > (protected and 5001044 or 5001028) then return {413} end
    local sequenceField = 'file:sequence:'..role
    local index = tonumber(redis.call('HGET',key,sequenceField) or '0') + 1
    if index > fileAttemptLimit then return {429} end
    for _,file in ipairs(files) do
      if file.id == fileId then return {409} end
    end
    local chargeField = fileChargeField(sessionId,fileId)
    if redis.call('HEXISTS',fileBudget,chargeField) == 1 then return {409} end
    if not canReserveFile(size) then return {503} end
    local transferDeadline = math.min(deadline,now + 120)
    local reservation = {id=fileId, role=role, index=index, size=size, deadline=transferDeadline}
    -- Consume the directional index before publishing a reservation, even if a later command fails.
    redis.call('HSET',key,sequenceField,index)
    redis.call('HSETEX',fileBudget,'EXAT',transferDeadline,'FIELDS',1,chargeField,size)
    local result = redis.pcall('HSETEX',key,'EXAT',transferDeadline,'FIELDS',1,filePending,cjson.encode(reservation))
    if result ~= 1 then
      redis.call('HDEL',fileBudget,chargeField)
      return {503}
    end
    return {201,cjson.encode(reservation)}
  end

  if not pending or pending.id ~= fileId or pending.role ~= role then return {404} end
  if not recipients or #files == #fileSlots then return {409} end
  local chargeField = fileChargeField(sessionId,fileId)
  if tonumber(redis.call('HGET',fileBudget,chargeField)) ~= pending.size then return {503} end
  if op == 'file-upload-check' then
    if pending.receiving then return {409} end
    if not fileHeadroom(pending.size) then return {503} end
    pending.receiving = true
    redis.call('HSETEX',key,'EXAT',pending.deadline,'FIELDS',1,filePending,cjson.encode(pending))
    return {200,pending.size,pending.deadline,protected and 1 or 0}
  end

  if op ~= 'file-commit' then return {403} end
  if not pending.receiving then return {409} end
  if #bytes ~= pending.size then return {400} end
  if not fileHeadroom(pending.size) then return {503} end
  local record = publicFile(pending)
  record.recipients = recipients
  recipients[role] = nil
  local slot, dataField = fileSlots[#files+1], 'file:data:'..fileId
  local stored = redis.pcall('HSET',key,slot,cjson.encode(record),dataField,bytes)
  if type(stored) == 'table' then return {503} end
  local extended = redis.pcall('HEXPIREAT',fileBudget,deadline,'FIELDS',1,chargeField)
  if type(extended) ~= 'table' or extended[1] ~= 1 then
    redis.call('HDEL',key,slot,dataField)
    return {503}
  end
  redis.call('HDEL',key,filePending)
  return {201}
end
