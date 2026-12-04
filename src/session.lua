-- A single script owns admission, participant authorization and deadline changes.
local op,id,code,who,ip,text,index = unpack(ARGV)
local now = tonumber(redis.call('TIME')[1])
local function limited(key, limit)
  local count = redis.call('INCR', key)
  if count == 1 then redis.call('EXPIRE',key,60) end
  return count > limit
end
if limited('limit:all',12000) then return {429} end
local key = 'session:' .. id
if op == 'create' then
  if limited('limit:create',200) or limited('create:'..ip,10) then return {429} end
  redis.call('ZREMRANGEBYSCORE','active','-inf',now)
  if redis.call('ZCARD','active') >= 100 then return {503} end
  if redis.call('EXISTS','code:'..code,key) > 0 then return {409} end
  local deadline = now + 600
  redis.call('HSET',key,'host',who,'code',code,'deadline',deadline)
  redis.call('EXPIREAT',key,deadline)
  redis.call('SET','code:'..code,id,'EXAT',deadline)
  redis.call('ZADD','active',deadline,id)
  redis.call('EXPIREAT','active',deadline)
  return {201,id,deadline}
end
if op == 'join' then
  if limited('limit:join',160) or limited('join:'..ip,20) then return {429} end
  id = redis.call('GET','code:'..code)
  if not id then return {404} end
  key = 'session:'..id
  local deadline = redis.call('HGET',key,'deadline')
  if not deadline or tonumber(deadline)<=now or redis.call('HEXISTS',key,'guest')==1 then return {404} end
  redis.call('HSET',key,'guest',who)
  redis.call('DEL','code:'..code)
  return {200,id,deadline}
end
local host,guest,deadline,lookup = unpack(redis.call('HMGET',key,'host','guest','deadline','code'))
if (who ~= host and who ~= guest) or not deadline or tonumber(deadline)<=now then return {401} end
if op == 'end' then
  redis.call('DEL',key)
  if not guest then redis.call('DEL','code:'..lookup) end
  redis.call('ZREM','active',id)
  return {200}
end
if op == 'state' then return {200,guest and 'PAIRED' or 'WAITING',deadline} end
if not guest then return {409} end
local role = who == host and 'host' or 'guest'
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
  return {200}
end
return {403}
