core.register_service("challenge", "http", function(applet)
    local token = applet.path:match("^/%.well%-known/acme%-challenge/([%w_-]+)$")
    local file = token and io.open("/challenge/.well-known/acme-challenge/" .. token, "rb")
    local body = file and file:read(512)
    if file then file:close() end
    if not body then
        applet:set_status(404)
        applet:start_response()
        return
    end
    applet:set_status(200)
    applet:add_header("Content-Type", "application/octet-stream")
    applet:add_header("Content-Length", tostring(#body))
    applet:start_response()
    applet:send(body)
end)
