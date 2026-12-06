const http = require('http');

function startKeepAliveServer(getStatus, port = process.env.PORT || 3000) {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(getStatus()));
  });
  server.listen(port, () => console.log(`[KeepAlive] ${port} portunda çalışıyor.`));
  return server;
}

module.exports = { startKeepAliveServer };
