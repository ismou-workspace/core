# Ismou

A platform of independent apps connected to a core. The core owns accounts, permissions, enrolled apps and authentication (OAuth 2.1 + OpenID Connect); apps get enrolled at runtime by an administrator, never know each other, and share entities through the core. Its documentation: [the SDK's `docs/`](https://github.com/ismou-workspace/sdk/tree/main/docs).

This repository is the core: its API (`api/`) and web client (`web/`), and its image, which is a whole Ismou.

## Install

One container:

```sh
docker run -d -p 8080:8080 -p 25:2525 -v ismou:/data -v ismou-backups:/backups -e BACKUP_FOLDER=/backups -e PUBLIC_URL=https://ismou.example.com ghcr.io/ismou-workspace/core
```

Put a TLS proxy (Caddy, Traefik, Coolify…) in front of port 8080, open it and create the first account: it administers the platform. Sign-up is then by invitation (Settings › Admin), unless you open it to anyone. The app store there lists Ismou's own apps: install those you want, and add other repositories you trust. Ismou downloads each one, runs it at an address of its own and enrolls it.

### Where the apps are

Every app has its own origin, never a path of Ismou's.

| Ismou is at   | An app is at                                 |
| ------------- | -------------------------------------------- |
| a domain name | `https://<id>.ismou.example.com`             |
| `localhost`   | `http://<id>.localhost`                      |
| an IP address | a port of its own, `http://192.168.1.2:8100` |

**With a domain name**, each app's subdomain needs a DNS record pointing at the server and a route to port 8080 with its certificate in the proxy: a wildcard of both (`*.ismou.example.com`), or one for each app. Ismou checks that a subdomain reaches it before installing on it.

With Caddy and a wildcard certificate (a DNS challenge):

```
ismou.example.com, *.ismou.example.com {
  tls {
    dns <your DNS provider> <its API token>
  }
  reverse_proxy ismou:8080
}
```

With Coolify, no wildcard certificate is needed: list the subdomains in the core's Domains, next to its own, and Coolify gets a certificate for each.

**With an IP address only**, the apps take ports from `APP_PORTS` (`8100-8149` by default): publish them under the same numbers (`-p 8100-8149:8100-8149`) and open them in the firewall. An app keeps its port while it is installed. Over plain http, a browser sends every port of an address the same cookies: Ismou keeps each app it runs to its own, but an app you host yourself on that machine would receive them all, so give such an app another name, or put it behind TLS.

**Mail.** The Mail app receives mail on port 2525 of the container: `-p 25:2525` leads port 25 of the host there (open it in the firewall; with Coolify, add `25:2525` to the core's Ports Mappings). Its administration checks that port 25 of its name reaches it.

**Backups** are made every night into `BACKUP_FOLDER`; put it on another disk than the data. Restoring one needs the server's key (Settings › Admin › Backup): keep it somewhere else.

Apps running on other servers enroll from their address, in Settings › Admin › Apps. [`deploy/docker-compose.yml`](deploy/docker-compose.yml) does the same, with Office's Document Server as an option. See [Marketplace](https://github.com/ismou-workspace/sdk/tree/main/docs/architecture/marketplace.md).

## Develop

Node 26 and pnpm 11.

```sh
pnpm install
pnpm dev
```

Runs the API (http://localhost:4000) and the web client (http://localhost:5173, which proxies the API) in watch mode. The first account created administers the platform; later ones need an invitation, unless an administrator opens sign-up. An app runs next to it with its own `pnpm dev` (clone its repository), and enrolls from its address.

```sh
pnpm lint && pnpm typecheck && pnpm test
pnpm build && pnpm start   # the built server, PUBLIC_URL=http://localhost:4000
```

## Release

`git tag v1.0.0 && git push --tags`: the tag's workflow publishes `ghcr.io/ismou-workspace/core` at that version (and `latest`).

`sdk-refresh.yml` takes the platform's packages released within the catalog's ranges by itself (hourly): it raises the patch version in `package.json`, tags it and publishes the image, as a tag would. A release out of a range (`2.0.0` for `^1.0.0`) is a deliberate edit of `pnpm-workspace.yaml`'s catalog.

## License

[MIT](LICENSE)
