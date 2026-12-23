// CloudFront Function (viewer request) for the client bucket: requests for files go through as they
// are; every other path is a client-side route (/portfolio, /stocks/BRK.B), so serve index.html.
// A distribution-wide 404 -> index.html error page would also rewrite the API's real 404s.
var FILE = /\.(?:js|mjs|css|map|html|svg|png|jpe?g|gif|webp|ico|txt|json|webmanifest|woff2?)$/i;

function handler(event) {
  var request = event.request;
  if (!FILE.test(request.uri)) {
    request.uri = '/index.html';
  }
  return request;
}
