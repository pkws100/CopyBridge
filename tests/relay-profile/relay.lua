-- base() contains the unmodified production session.lua in this test process.
local op,id,code,who = unpack(ARGV)
local value,seq = ARGV[6],tonumber(ARGV[7])
if op == 'create' then
  local result = base()
  if result[1]==201 then redis.call('HSET','session:'..id,'pk:host',value) end
  return result
end
if op == 'end' then return base() end
if op == 'join' then
  id = redis.call('GET','code:'..code)
  if not id then return {409} end
end
local key = 'session:'..id
local host,guest,deadline = unpack(redis.call('HMGET',key,'host','guest','deadline'))
if not deadline or tonumber(deadline)<=tonumber(redis.call('TIME')[1]) then return {401} end
if op == 'join' then
  if guest or value == redis.call('HGET',key,'pk:host') then return {409} end
  redis.call('HSET',key,'guest',who,'pk:guest',value)
  return {200,id,deadline}
end
local role,peer
if host==who then role,peer='host','guest'
elseif guest==who then role,peer='guest','host'
else return {401} end
if op=='keys' then
  return {200,redis.call('HGET',key,'pk:host'),redis.call('HGET',key,'pk:guest') or ''}
end
if not guest then return {403} end
if op=='approve' then
  if redis.call('HSETNX',key,'ok:'..role,value)==0 then return {409} end
  return {200}
end
if op=='peerProof' then return {200,redis.call('HGET',key,'ok:'..peer) or ''} end
if redis.call('HEXISTS',key,'ok:host')+redis.call('HEXISTS',key,'ok:guest')~=2 then return {403} end
if op=='send' then
  local prev=tonumber(redis.call('HGET',key,'seq:'..role) or '0')
  local count=tonumber(redis.call('HGET',key,'count') or '0')
  local total=tonumber(redis.call('HGET',key,'size') or '0')+#value
  if count>=20 or total>8388608 then return {429} end
  if seq~=prev+1 then return {409} end
  redis.call('HSET',key,'seq:'..role,seq,'msg:'..role..':'..seq,value,'count',count+1,'size',total)
  return {200}
end
if op=='read' then return {200,redis.call('HGET',key,'msg:'..peer..':'..seq) or ''} end
return {403}
