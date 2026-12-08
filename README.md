# Ismou

A platform of independent apps connected to a core. The core owns accounts, permissions, enrolled apps and authentication (OAuth 2.1 + OpenID Connect); apps get enrolled at runtime by an administrator, never know each other, and share entities through the core. Its documentation: [the SDK's `docs/`](https://github.com/ismou-workspace/sdk/tree/main/docs).

This repository is the core: its API (`api/`) and web client (`web/`), and its image, which is a whole Ismou.

## Install

One container, one volume:

```sh
docker run -d -p 8080:8080 -p 25:2525 -v ismou:/data -e PUBLIC_URL=https://ismou.example.com ghcr.io/ismou-workspace/core
```

Put a TLS proxy (Caddy, Traefik, Coolify…) in front of port 8080, open it and create the first account: it administers the platform. Sign-up is then by invitation (Admin › General), unless you open it to anyone. Admin › Marketplace lists Ismou's own applications: install those you want, and add other repositories you trust. Ismou downloads each one, runs it under its own address (`https://ismou.example.com/apps/<id>`) and enrolls it.

**Mail.** The Mail app receives mail on port 2525 of the container: `-p 25:2525` leads port 25 of the host there (open it in the firewall; with Coolify, add `25:2525` to the core's Ports Mappings). Its administration checks that port 25 of its name reaches it.

**Applications on subdomains.** Each application can rather live on a subdomain, named after its id (`https://contacts.ismou.example.com`): an origin of its own, safer. Each installed app's subdomain needs a DNS record pointing at the server (one each, or a wildcard `*.ismou.example.com`) and a route to port 8080 with its certificate in the proxy; then switch in Admin › Marketplace › Where installed apps live. Ismou checks that every installed app's subdomain reaches it before moving anything, and that a new app's does before installing it.

With Coolify, no wildcard certificate needed: list the subdomains in the core's Domains, next to its own, and Coolify gets a certificate for each:

```
https://ismou.example.com,https://calendar.ismou.example.com,https://contacts.ismou.example.com,https://drive.ismou.example.com,https://google.ismou.example.com,https://office.ismou.example.com
```

With Caddy and a wildcard certificate (a DNS challenge):

```
ismou.example.com, *.ismou.example.com {
  tls {
    dns <your DNS provider> <its API token>
  }
  reverse_proxy ismou:8080
}
```
Applications running on other servers enroll from their address, in Admin › Applications. [`deploy/docker-compose.yml`](deploy/docker-compose.yml) does the same, with Office's Document Server as an option. See [Marketplace](https://github.com/ismou-workspace/sdk/tree/main/docs/architecture/marketplace.md).

## Develop

Node 26 and pnpm 11.

```sh
pnpm install
pnpm dev
```

Runs the API (http://localhost:4000) and the web client (http://localhost:5173, which proxies the API) in watch mode. The first account created administers the platform; later ones need an invitation, unless Admin › General opens sign-up. An app runs next to it with its own `pnpm dev` (clone its repository), and enrolls from its address.

```sh
pnpm lint && pnpm typecheck && pnpm test
pnpm build && pnpm start   # the built server, PUBLIC_URL=http://localhost:4000
```

## Release

`git tag v0.2.0 && git push --tags`: the tag's workflow publishes `ghcr.io/ismou-workspace/core` at that version (and `latest`).

`sdk-refresh.yml` takes the platform's packages released within the catalog's ranges by itself (hourly): it raises the patch version in `package.json`, tags it and publishes the image, as a tag would. A release out of a range (`0.6.0` for `^0.5.0`) is a deliberate edit of `pnpm-workspace.yaml`'s catalog.

## License

[MIT](LICENSE)
