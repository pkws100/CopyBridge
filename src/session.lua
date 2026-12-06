-- A single script owns admission, participant authorization and deadline changes.
local op,id,code,who,ip,text,index,day = unpack(ARGV)
local now = tonumber(redis.call('TIME')[1])
local roles = {'host','guest','guest2','guest3'}
local active = 'active:sessions'
-- Tagessummen ohne jede Kennung. Ein Schluessel je Kennzahl und Tag, nach 90
-- Tagen abgelaufen, damit der Zaehler nicht mit der Zahl der Nutzer waechst.
local function bump(name)
  local key = 'stat:' .. day .. ':' .. name
  if redis.call('INCR',key) == 1 then redis.call('EXPIRE',key,7776000) end
end
local function limited(key, limit)
  local count = redis.call('INCR', key)
  if count == 1 then redis.call('EXPIRE',key,60) end
  return count > limit
end
local function releaseCode(code, id)
  if code and redis.call('GET','code:'..code) == id then
    redis.call('DEL','code:'..code)
  end
end
local function trackSession(sessionId, deadline)
  redis.call('HSETEX',active,'EXAT',deadline,'FIELDS',1,sessionId,1)
end
local function migrateActiveSessions()
  local entries = redis.call('ZRANGE','active',0,-1,'WITHSCORES')
  if #entries == 0 then return end
  for i = 1,#entries,2 do
    local sessionId = entries[i]
    local deadline = tonumber(entries[i+1])
    if deadline > now and redis.call('EXISTS','session:'..sessionId) == 1 then
      trackSession(sessionId,deadline)
    end
  end
  redis.call('DEL','active')
end
-- Seitenaufrufe zaehlen nur die Tagessumme und laufen daher nicht gegen das
-- Kontingent der Sitzungen. Jenseits der Obergrenze wird nicht mehr gezaehlt.
if op == 'view' then
  if not limited('limit:view',60000) then bump('views') end
  return {200}
end
-- Ending a session must not allocate a counter or wait for rate limits to reset.
if op ~= 'end' and limited('limit:all',360000) then return {429} end
local key = 'session:' .. id
-- Mobilfunkanbieter teilen eine Adresse auf viele Kunden auf, daher sind die
-- Kontingente pro Gegenstelle grosszuegig; die globalen Limits tragen den Schutz.
if op == 'create' then
  if limited('limit:create',2000) or limited('create:'..ip,30) then return {429} end
  migrateActiveSessions()
  -- HKEYS excludes expired fields even before Redis reclaims their memory.
  if #redis.call('HKEYS',active) >= 1000 then return {503} end
  if redis.call('EXISTS','code:'..code,key) > 0 then return {409} end
  local deadline = now + 600
  redis.call('HSET',key,'version','2','host',who,'code',code,'deadline',deadline)
  redis.call('EXPIREAT',key,deadline)
  redis.call('SET','code:'..code,id,'EXAT',deadline)
  trackSession(id,deadline)
  bump('sessions')
  return {201,id,deadline}
end
if op == 'join' then
  if limited('limit:join',1600) or limited('join:'..ip,60) then return {429} end
  id = redis.call('GET','code:'..code)
  if not id then return {404} end
  key = 'session:'..id
  local deadline,original,guest,guest2,guest3,version,invite,inviteExpires = unpack(
    redis.call('HMGET',key,'deadline','code','guest','guest2','guest3','version','invite','inviteExpires')
  )
  if not deadline or tonumber(deadline)<=now then return {404} end
  if code == original and not guest then
    redis.call('HSET',key,'guest',who)
  elseif version == '2' and guest and not guest3 and code == invite and (tonumber(inviteExpires) or 0) > now then
    redis.call('HSET',key,guest2 and 'guest3' or 'guest2',who)
    redis.call('HDEL',key,'invite','inviteExpires')
  else
    return {404}
  end
  redis.call('DEL','code:'..code)
  bump('joins')
  return {200,id,deadline}
end
local host,guest,guest2,guest3,deadline,lookup,version,invite,inviteExpires = unpack(
  redis.call('HMGET',key,'host','guest','guest2','guest3','deadline','code','version','invite','inviteExpires')
)
if not deadline or tonumber(deadline)<=now then return {401} end
local members = {host,guest,guest2,guest3}
local role
local deviceCount = 0
for i,member in ipairs(members) do
  if member then deviceCount = deviceCount + 1 end
  if member == who then role = roles[i] end
end
if not role then return {401} end
local groupRoom = version == '2'
local canInvite = groupRoom and role == 'host' and guest and deviceCount < #roles
local inviteUntil = tonumber(inviteExpires) or 0
if inviteUntil <= now then inviteUntil = 0 end
if op == 'end' then
  redis.call('DEL',key)
  releaseCode(lookup,id)
  releaseCode(invite,id)
  redis.call('HDEL',active,id)
  redis.call('ZREM','active',id)
  -- Erst nach dem Loeschen, damit der Zaehler am Speicherlimit nichts belegt.
  bump('deleted')
  return {200}
end
if op == 'state' then
  local receivedField = 'received:'..role
  if not groupRoom then
    local peer = role == 'host' and 'guest' or 'host'
    receivedField = 'count:'..peer
  end
  local sentCount,receivedCount = unpack(redis.call('HMGET',key,'count:'..role,receivedField))
  local inviteCode = false
  if role == 'host' then
    local candidate
    if not guest then candidate = lookup
    elseif inviteUntil > 0 then candidate = invite end
    if candidate and redis.call('GET','code:'..candidate) == id then inviteCode = candidate end
  end
  return {
    200,guest and 'PAIRED' or 'WAITING',deadline,deviceCount,canInvite and 1 or 0,inviteUntil,
    tonumber(sentCount or '0'),tonumber(receivedCount or '0'),inviteCode
  }
end
if op == 'invite' then
  if role ~= 'host' then return {403} end
  if not canInvite or inviteUntil > 0 then return {409} end
  local issued = 'issued:'..code
  if code == lookup or redis.call('HEXISTS',key,issued) == 1 or redis.call('EXISTS','code:'..code) == 1 then
    return {409}
  end
  local expiresAt = math.min(now + 60,tonumber(deadline))
  redis.call('HSET',key,'invite',code,'inviteExpires',expiresAt,issued,'1')
  redis.call('SET','code:'..code,id,'EXAT',expiresAt)
  return {201,code,expiresAt,deviceCount}
end
if not guest then return {409} end
-- Rooms created by the previous version keep their existing two-device queues.
if not groupRoom then
  if op == 'next' then
    local peer = role == 'host' and 'guest' or 'host'
    return {200,redis.call('HGET',key,peer..':'..index)}
  end
  if op == 'send' then
    local count = tonumber(redis.call('HGET',key,'count:'..role) or '0')
    local field = role..':'..index
    if tonumber(index) == count and redis.call('HGET',key,field) == text then return {200} end
    if count >= 32 then return {429} end
    if tonumber(index) ~= count+1 then return {409} end
    redis.call('HSET',key,field,text,'count:'..role,index)
    bump('messages')
    return {200}
  end
  return {403}
end
local inbox = 'inbox:'..role..':'
if op == 'next' then
  local message = redis.call('HGET',key,inbox..index)
  return {200,message and redis.call('HGET',key,'message:'..message)}
end
if op ~= 'send' then return {403} end
local count = tonumber(redis.call('HGET',key,'count:'..role) or '0')
local sent = 'sent:'..role..':'..index
local requested = tonumber(index)
if requested <= count then
  local message = redis.call('HGET',key,sent)
  if message and redis.call('HGET',key,'message:'..message) == text then return {200} end
  return {409}
end
local total = tonumber(redis.call('HGET',key,'total') or '0')
if count >= 32 or total >= 64 then return {429} end
if requested ~= count+1 then return {409} end
local message = total + 1
local fields = {'total',message,'message:'..message,text,'count:'..role,index,sent,message}
-- Store each text once and append a reference only to current recipients' inboxes.
for i,member in ipairs(members) do
  local recipient = roles[i]
  if member and recipient ~= role then
    local received = 'received:'..recipient
    local position = tonumber(redis.call('HGET',key,received) or '0') + 1
    fields[#fields+1] = received
    fields[#fields+1] = position
    fields[#fields+1] = 'inbox:'..recipient..':'..position
    fields[#fields+1] = message
  end
end
redis.call('HSET',key,unpack(fields))
bump('messages')
return {200}
