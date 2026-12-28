// Which addresses only the computer's own network reaches. A hub shared on such a network alone is had over plain http,
// and the page its link opens offers Paperboat there too (join-server.js). Plain JavaScript (types in localHost.d.ts):
// join-server.js writes the function's own text into the page's script, so it uses nothing outside itself.

/** Whether `hostname`, as `location.hostname` or `new URL().hostname` writes it, is this computer, a name of the network
 *  (`server.local`), or a private or link-local address. */
export function isLocalNetworkHost(hostname) {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "[::1]" || /\.local\.?$/.test(host)) return true;
  if (/^\[(f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/.test(host)) return true;
  const ip = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ip) return false;
  const [a, b] = [Number(ip[1]), Number(ip[2])];
  return (
    a === 10 || a === 127 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254)
  );
}
