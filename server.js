import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import { WebSocketServer } from 'ws';
import { buildTwiml, handleStream } from './twilio/handler.js';

const app = express();
app.use(express.urlencoded({ extended: false }));

app.get('/', (_req, res) => res.send('daily-dial up'));

// Twilio Voice webhook — point your phone number at POST /voice
app.post('/voice', (req, res) => {
  const publicUrl = process.env.PUBLIC_URL || `https://${req.headers.host}`;
  res.type('text/xml').send(buildTwiml(publicUrl));
});

const server = http.createServer(app);

const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  if (req.url === '/stream') {
    wss.handleUpgrade(req, socket, head, (ws) => handleStream(ws));
  } else {
    socket.destroy();
  }
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`listening on :${port}`));
