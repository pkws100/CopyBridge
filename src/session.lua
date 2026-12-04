-- A single script owns admission, participant authorization and deadline changes.
local op,id,code,who,ip = unpack(ARGV)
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
  if limited('limit:join',300) or limited('join:'..ip,5) or limited('attempt:'..code,5) then return {429} end
  id = redis.call('GET','code:'..code)
  if not id then return {409} end
  key = 'session:'..id
  if redis.call('EXISTS',key)==0 or redis.call('HSETNX',key,'guest',who)==0 then return {409} end
  return {200,id,redis.call('HGET',key,'deadline')}
end
local host,guest,deadline,lookup = unpack(redis.call('HMGET',key,'host','guest','deadline','code'))
if (who ~= host and who ~= guest) or not deadline or tonumber(deadline)<=now then return {401} end
if op == 'end' then
  redis.call('DEL',key,'code:'..lookup)
  redis.call('ZREM','active',id)
  return {200}
end
if op == 'state' then return {200,guest and 'PENDING' or 'WAITING',deadline} end
return {403}
