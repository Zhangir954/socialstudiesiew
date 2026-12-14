// TCP proxy that adds a fixed delay in each direction, to test the game at Wi-Fi/Internet
// round-trip times against the local Firebase Database emulator.
//   node scripts/delay-proxy.mjs [listenPort=9001] [targetPort=9000] [delayMsEachWay=90]
// Then open the game with ?emudb=9001 (see src/net/firebase.js).
import net from 'node:net';

const [listen = 9001, target = 9000, delay = 90] = process.argv.slice(2).map(Number);

function pipeDelayed(from, to) {
  from.on('data', (chunk) => setTimeout(() => { if (!to.destroyed) to.write(chunk); }, delay));
  from.on('end', () => setTimeout(() => to.end(), delay));
  from.on('error', () => to.destroy());
}

net.createServer((client) => {
  const server = net.connect(target, '127.0.0.1');
  pipeDelayed(client, server);
  pipeDelayed(server, client);
  server.on('error', () => client.destroy());
}).listen(listen, '127.0.0.1', () => {
  console.log(`delay proxy :${listen} -> :${target}, +${delay} ms each way (${2 * delay} ms round trip)`);
});
