using Workerd = import "/workerd/workerd.capnp";

const config :Workerd.Config = (
  services = [
    (name = "samaj", worker = (
      compatibilityDate = "2026-07-30",
      modules = [
        (name = "entry.js", esModule = embed "entry.js"),
        (name = "index.js", esModule = embed "index.js"),
        (name = "pipeline.js", esModule = embed "pipeline.js"),
        (name = "intelligence.js", esModule = embed "intelligence.js")
      ],
      bindings = [(name = "NEWS_ANALYZE_TOKEN", fromEnvironment = "NEWS_ANALYZE_TOKEN")],
      globalOutbound = "offline"
    )),
    (name = "offline", network = (allow = []))
  ],
  sockets = [(name = "http", address = "127.0.0.1:8787", http = (), service = "samaj")]
);
