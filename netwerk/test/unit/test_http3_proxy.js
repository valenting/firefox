/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/* import-globals-from head_cache.js */
/* import-globals-from head_cookies.js */
/* import-globals-from head_channels.js */
/* import-globals-from head_servers.js */

function makeChan(uri) {
  let chan = NetUtil.newChannel({
    uri,
    loadUsingSystemPrincipal: true,
  }).QueryInterface(Ci.nsIHttpChannel);
  chan.loadFlags = Ci.nsIChannel.LOAD_INITIAL_DOCUMENT_URI;
  return chan;
}

function channelOpenPromise(chan, flags) {
  return new Promise(resolve => {
    function finish(req, buffer) {
      resolve([req, buffer]);
    }
    chan.asyncOpen(new ChannelListener(finish, null, flags));
  });
}

let proxyHost;
let proxyPort;
let proxyAuth;

add_setup(async function () {
  Services.prefs.setBoolPref("network.proxy.allow_hijacking_localhost", true);
  Services.prefs.setBoolPref("network.dns.disableIPv6", true);
  Services.prefs.setIntPref("network.webtransport.datagram_size", 1500);
  Services.prefs.setCharPref("network.dns.localDomains", "foo.example.com");
  let certdb = Cc["@mozilla.org/security/x509certdb;1"].getService(
    Ci.nsIX509CertDB
  );
  addCertFromFile(certdb, "http2-ca.pem", "CTu,u,u");

  proxyHost = "foo.example.com";
  proxyPort = Services.env.get("MOZHTTP3_PORT_MASQUE");
  proxyAuth = "";

  // A dummy request to make sure AltSvcCache::mStorage is ready.
  let chan = makeChan(`https://localhost`);
  await channelOpenPromise(chan, CL_EXPECT_FAILURE);

  const pps = Cc["@mozilla.org/network/protocol-proxy-service;1"].getService();
  let filter = new NodeProxyFilter(
    "connect-udp",
    proxyHost,
    proxyPort,
    0,
    "/.well-known/masque/udp/{target_host}/{target_port}/",
    proxyAuth
  );
  pps.registerFilter(filter, 10);

  registerCleanupFunction(() => {
    Services.prefs.clearUserPref("network.proxy.allow_hijacking_localhost");
  });
});

add_task(async function test_http_connect() {
  let chan = makeChan(`https://www.google.com`);
  await channelOpenPromise(chan, CL_IGNORE_CL | CL_ALLOW_UNKNOWN_CL);
});

add_task(async function test_connect_udp() {
  Services.prefs.setCharPref(
    "network.http.http3.alt-svc-mapping-for-testing",
    `www.cloudflare.com;h3=:443`
  );

  let chan = makeChan(`https://www.cloudflare.com/en-gb/`);
  await channelOpenPromise(chan, CL_IGNORE_CL | CL_ALLOW_UNKNOWN_CL);
});
