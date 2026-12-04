FROM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY public public
COPY src src
COPY release/https.js release/front.js ./
# Only the listening endpoint changes; all request handlers are the pinned MVP.
RUN test "$(grep -Fxc 'server.listen(8080);' src/server.js)" = 1 && sed -i 's@^server.listen(8080);$@server.listen({path:"/socket/app.sock",writableAll:true,readableAll:true});@' src/server.js
USER node
CMD ["node","src/server.js"]
