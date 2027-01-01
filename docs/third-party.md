# Third-party software

Made by `scripts/licenses.mjs`, on win32. The full texts are in [third-party-licenses.txt](third-party-licenses.txt), and a copy is in the container of the website.

Packages for one operating system, such as those that end in `win32-x64`, are replaced by the ones for Linux when the product is built on a server. There, `@img/sharp` brings the library libvips (LGPL-3.0-or-later) as a package of its own. `pdfjs-dist` also brings four Liberation fonts under the GPL, which the container of the API leaves out.

Besides these packages, an installation runs PostgreSQL (PostgreSQL License), Caddy (Apache-2.0), Node.js (MIT) and Debian, each as its own unchanged program. The virus scanner ClamAV (GPL-2.0) is optional and a separate program too.

| Package | Version | Licence |
| :--- | :--- | :--- |
| [@babel/code-frame](https://babel.dev/docs/en/next/babel-code-frame) | 7.29.20 | MIT |
| [@babel/compat-data](https://github.com/babel/babel#readme) | 7.29.17 | MIT |
| [@babel/core](https://babel.dev/docs/en/next/babel-core) | 7.29.21 | MIT |
| [@babel/generator](https://babel.dev/docs/en/next/babel-generator) | 7.29.21 | MIT |
| [@babel/helper-compilation-targets](https://github.com/babel/babel#readme) | 7.29.17 | MIT |
| [@babel/helper-globals](https://github.com/babel/babel#readme) | 7.29.17 | MIT |
| [@babel/helper-module-imports](https://babel.dev/docs/en/next/babel-helper-module-imports) | 7.29.17 | MIT |
| [@babel/helper-module-transforms](https://babel.dev/docs/en/next/babel-helper-module-transforms) | 7.29.20 | MIT |
| [@babel/helper-string-parser](https://babel.dev/docs/en/next/babel-helper-string-parser) | 7.29.20 | MIT |
| [@babel/helper-validator-identifier](https://github.com/babel/babel#readme) | 7.29.20 | MIT |
| [@babel/helper-validator-option](https://github.com/babel/babel#readme) | 7.29.17 | MIT |
| [@babel/helpers](https://babel.dev/docs/en/next/babel-helpers) | 7.29.20 | MIT |
| [@babel/parser](https://babel.dev/docs/en/next/babel-parser) | 7.29.21 | MIT |
| [@babel/runtime](https://babel.dev/docs/en/next/babel-runtime) | 8.1.8 | MIT |
| [@babel/template](https://babel.dev/docs/en/next/babel-template) | 7.29.17 | MIT |
| [@babel/traverse](https://babel.dev/docs/en/next/babel-traverse) | 7.29.20 | MIT |
| [@babel/types](https://babel.dev/docs/en/next/babel-types) | 7.29.20 | MIT |
| [@base-ui/react](https://base-ui.com) | 1.10.0 | MIT |
| [@base-ui/utils](https://github.com/mui/base-ui#readme) | 0.6.0 | MIT |
| [@borewit/text-codec](https://github.com/Borewit/text-codec#readme) | 1.0.0 | MIT |
| [@date-fns/tz](https://github.com/date-fns/date-fns#readme) | 1.5.0 | MIT |
| [@fastify/ajv-compiler](https://github.com/fastify/ajv-compiler#readme) | 4.0.9 | MIT |
| [@fastify/busboy](https://github.com/fastify/busboy#readme) | 3.2.7 | MIT |
| [@fastify/cookie](https://github.com/fastify/fastify-cookie#readme) | 11.1.6 | MIT |
| [@fastify/cors](https://github.com/fastify/fastify-cors#readme) | 11.4.3 | MIT |
| [@fastify/deepmerge](https://github.com/fastify/deepmerge#readme) | 3.2.4 | MIT |
| [@fastify/error](https://github.com/fastify/fastify-error#readme) | 4.3.0 | MIT |
| [@fastify/fast-json-stringify-compiler](https://github.com/fastify/fast-json-stringify-compiler#readme) | 5.2.0 | MIT |
| [@fastify/formbody](https://github.com/fastify/fastify-formbody#readme) | 9.0.2 | MIT |
| [@fastify/forwarded](https://github.com/fastify/forwarded#readme) | 3.1.2 | MIT |
| [@fastify/helmet](https://github.com/fastify/fastify-helmet#readme) | 13.2.1 | MIT |
| [@fastify/merge-json-schemas](https://github.com/fastify/merge-json-schemas#readme) | 0.2.2 | MIT |
| [@fastify/middie](https://github.com/fastify/middie#readme) | 9.4.0 | MIT |
| [@fastify/multipart](https://github.com/fastify/fastify-multipart#readme) | 10.1.10 | MIT |
| [@fastify/proxy-addr](https://github.com/fastify/proxy-addr#readme) | 5.1.3 | MIT |
| [@fastify/rate-limit](https://github.com/fastify/fastify-rate-limit#readme) | 11.3.1 | MIT |
| [@floating-ui/core](https://floating-ui.com) | 1.8.1 | MIT |
| [@floating-ui/dom](https://floating-ui.com) | 1.8.1 | MIT |
| [@floating-ui/react-dom](https://floating-ui.com/docs/react-dom) | 2.1.10 | MIT |
| [@floating-ui/utils](https://floating-ui.com) | 0.2.13 | MIT |
| [@fontsource-variable/red-hat-display](https://fontsource.org/fonts/red-hat-display) | 6.0.1 | OFL-1.1 |
| [@fontsource-variable/red-hat-text](https://fontsource.org/fonts/red-hat-text) | 6.0.1 | OFL-1.1 |
| [@img/colour](https://github.com/lovell/colour#readme) | 1.1.0 | MIT |
| [@img/sharp-win32-x64](https://sharp.pixelplumbing.com) | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later |
| [@jridgewell/gen-mapping](https://github.com/jridgewell/sourcemaps/tree/main/packages/gen-mapping) | 0.3.13 | MIT |
| [@jridgewell/remapping](https://github.com/jridgewell/sourcemaps/tree/main/packages/remapping) | 2.3.5 | MIT |
| [@jridgewell/resolve-uri](https://github.com/jridgewell/resolve-uri#readme) | 3.1.3 | MIT |
| [@jridgewell/sourcemap-codec](https://github.com/jridgewell/sourcemaps/tree/main/packages/sourcemap-codec) | 1.6.0 | MIT |
| [@jridgewell/trace-mapping](https://github.com/jridgewell/sourcemaps/tree/main/packages/trace-mapping) | 0.3.31 | MIT |
| [@lukeed/csprng](https://github.com/lukeed/csprng#readme) | 1.1.0 | MIT |
| [@lukeed/ms](https://github.com/lukeed/ms#readme) | 2.0.2 | MIT |
| [@microsoft/tsdoc](https://tsdoc.org/) | 0.17.1 | MIT |
| [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas#readme) | 1.2.1 | MIT |
| [@napi-rs/canvas-win32-x64-msvc](https://github.com/Brooooooklyn/canvas#readme) | 1.2.1 | MIT |
| [@nestjs/common](https://nestjs.com) | 12.8.0 | MIT |
| [@nestjs/core](https://nestjs.com) | 12.8.0 | MIT |
| [@nestjs/mapped-types](https://github.com/nestjs/mapped-types#readme) | 12.0.1 | MIT |
| [@nestjs/platform-fastify](https://nestjs.com) | 12.8.0 | MIT |
| [@nestjs/swagger](https://github.com/nestjs/swagger#readme) | 12.2.0 | MIT |
| [@next/env](https://github.com/vercel/next.js#readme) | 16.5.3 | MIT |
| [@next/safe-image-optimization](https://github.com/vercel-labs/next-safe-image-optimization#readme) | 0.0.5 | MIT |
| [@next/safe-image-optimization-win32-x64-msvc](https://github.com/vercel-labs/next-safe-image-optimization#readme) | 0.0.5 | MIT |
| [@next/swc-win32-x64-msvc](https://github.com/vercel/next.js#readme) | 16.5.3 | MIT |
| [@node-rs/argon2](https://github.com/napi-rs/node-rs) | 2.2.2 | MIT |
| [@node-rs/argon2-win32-x64-msvc](https://github.com/napi-rs/node-rs) | 2.2.2 | MIT |
| [@node-saml/node-saml](https://github.com/node-saml/node-saml#readme) | 5.3.0 | MIT |
| [@opentelemetry/api](https://github.com/open-telemetry/opentelemetry-js/tree/main/api) | 1.10.0 | Apache-2.0 |
| [@pdf-lib/standard-fonts](https://github.com/Hopding/standard-fonts) | 1.0.0 | MIT |
| [@pdf-lib/upng](https://github.com/Hopding/upng#readme) | 1.0.1 | MIT |
| [@pinojs/redact](https://github.com/pinojs/redact#readme) | 0.4.0 | MIT |
| [@scarf/scarf](https://github.com/scarf-sh/scarf-js) | 1.4.0 | Apache-2.0 |
| [@standard-schema/spec](https://standardschema.dev) | 1.1.0 | MIT |
| [@swc/helpers](https://swc.rs) | 0.5.24 | Apache-2.0 |
| [@tanstack/query-core](https://tanstack.com/query) | 5.109.0 | MIT |
| [@tanstack/react-query](https://tanstack.com/query) | 5.109.0 | MIT |
| [@tesseract.js-data/eng](https://github.com/naptha/tessdata) | 1.0.0 | MIT |
| [@tokenizer/inflate](https://github.com/Borewit/tokenizer-inflate#readme) | 0.6.1 | MIT |
| [@tokenizer/token](https://github.com/Borewit/tokenizer-token#readme) | 1.0.0 | MIT |
| [@types/node](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/node) | 24.19.5 | MIT |
| [@types/qs](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/qs) | 6.15.1 | MIT |
| [@types/react](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/react) | 19.3.4 | MIT |
| [@types/xml-encryption](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/xml-encryption) | 1.2.4 | MIT |
| [@types/xml2js](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/xml2js) | 0.4.14 | MIT |
| [@xmldom/is-dom-node](https://github.com/xmldom/is-dom-node#readme) | 1.0.1 | MIT |
| [@xmldom/xmldom](https://github.com/xmldom/xmldom) | 0.8.15 | MIT |
| [@zone-eu/mailsplit](https://github.com/zone-eu/mailsplit#readme) | 5.4.34 | (MIT OR EUPL-1.1+) |
| [abstract-logging](https://github.com/jsumners/abstract-logging#readme) | 2.0.1 | MIT |
| [ajv](https://ajv.js.org) | 8.21.0 | MIT |
| [ajv-formats](https://github.com/ajv-validator/ajv-formats#readme) | 3.0.1 | MIT |
| [ansi-regex](https://github.com/chalk/ansi-regex#readme) | 5.0.1 | MIT |
| [ansi-styles](https://github.com/chalk/ansi-styles#readme) | 4.3.0 | MIT |
| [argparse](https://github.com/nodeca/argparse#readme) | 3.0.5 | PSF-2.0 |
| [atomic-sleep](https://github.com/davidmarkclements/atomic-sleep#readme) | 1.0.0 | MIT |
| [avvio](https://github.com/fastify/avvio#readme) | 9.3.1 | MIT |
| [aws4fetch](https://github.com/mhart/aws4fetch#readme) | 1.0.20 | MIT |
| [baseline-browser-mapping](https://github.com/web-platform-dx/baseline-browser-mapping#readme) | 2.11.46 | Apache-2.0 |
| [bmp-js](https://github.com/shaozilee/bmp-js#readme) | 0.1.0 | MIT |
| [browserslist](https://github.com/browserslist/browserslist#readme) | 4.30.0 | MIT |
| [camelcase](https://github.com/sindresorhus/camelcase#readme) | 5.3.1 | MIT |
| [caniuse-lite](https://github.com/browserslist/caniuse-lite#readme) | 1.0.30001835 | CC-BY-4.0 |
| [client-only](https://reactjs.org/) | 0.0.1 | MIT |
| [cliui](https://github.com/yargs/cliui#readme) | 6.0.0 | ISC |
| [color-convert](https://github.com/Qix-/color-convert#readme) | 2.0.1 | MIT |
| [color-name](https://github.com/colorjs/color-name) | 1.1.4 | MIT |
| [convert-source-map](https://github.com/thlorenz/convert-source-map) | 2.0.0 | MIT |
| [cookie](https://github.com/jshttp/cookie#readme) | 2.0.2 | MIT |
| [cron-parser](https://github.com/harrisiirak/cron-parser#readme) | 5.12.1 | MIT |
| [csstype](https://github.com/frenic/csstype#readme) | 3.2.4 | MIT |
| [date-fns](https://github.com/date-fns/date-fns#readme) | 4.4.0 | MIT |
| [debug](https://github.com/debug-js/debug#readme) | 4.4.3 | MIT |
| [decamelize](https://github.com/sindresorhus/decamelize#readme) | 1.2.0 | MIT |
| [decimal.js](https://github.com/MikeMcl/decimal.js#readme) | 10.6.0 | MIT |
| [dequal](https://github.com/lukeed/dequal#readme) | 2.0.3 | MIT |
| [detect-libc](https://github.com/lovell/detect-libc#readme) | 2.1.2 | Apache-2.0 |
| [dijkstrajs](https://github.com/tcort/dijkstrajs) | 1.0.3 | MIT |
| [electron-to-chromium](https://github.com/Kilian/electron-to-chromium#readme) | 1.5.517 | ISC |
| [emoji-regex](https://mths.be/emoji-regex) | 8.0.0 | MIT |
| [encoding-japanese](https://github.com/polygonplanet/encoding.js) | 2.5.0 | MIT |
| [es-toolkit](https://es-toolkit.dev) | 1.53.2 | MIT |
| [escalade](https://github.com/lukeed/escalade#readme) | 3.2.0 | MIT |
| [escape-html](https://github.com/component/escape-html#readme) | 1.0.3 | MIT |
| [fast-decode-uri-component](https://github.com/delvedor/fast-decode-uri-component#readme) | 1.0.1 | MIT |
| [fast-deep-equal](https://github.com/epoberezkin/fast-deep-equal#readme) | 3.1.5 | MIT |
| [fast-json-stringify](https://github.com/fastify/fast-json-stringify#readme) | 7.4.3 | MIT |
| [fast-querystring](https://github.com/anonrig/fast-querystring#readme) | 1.1.2 | MIT |
| [fast-safe-stringify](https://github.com/davidmarkclements/fast-safe-stringify#readme) | 2.1.1 | MIT |
| [fast-uri](https://github.com/fastify/fast-uri) | 3.1.9 | BSD-3-Clause |
| [fast-uri](https://github.com/fastify/fast-uri) | 4.2.4 | BSD-3-Clause |
| [fastify](https://fastify.dev/) | 5.12.10 | MIT |
| [fastify-plugin](https://github.com/fastify/fastify-plugin#readme) | 6.0.1 | MIT |
| [fastq](https://github.com/mcollina/fastq#readme) | 1.20.5 | ISC |
| [file-type](https://github.com/sindresorhus/file-type#readme) | 22.3.0 | MIT |
| [find-my-way](https://github.com/delvedor/find-my-way#readme) | 9.10.2 | MIT |
| [find-up](https://github.com/sindresorhus/find-up#readme) | 4.1.0 | MIT |
| [gensync](https://github.com/loganfsmyth/gensync) | 1.0.0-beta.2 | MIT |
| [get-caller-file](https://github.com/stefanpenner/get-caller-file#readme) | 2.0.5 | ISC |
| [has-flag](https://github.com/sindresorhus/has-flag#readme) | 4.0.0 | MIT |
| [he](https://mths.be/he) | 1.2.0 | MIT |
| [helmet](https://helmet.js.org/) | 8.3.1 | MIT |
| [iconv-lite](https://github.com/pillarjs/iconv-lite) | 0.7.4 | MIT |
| [idb-keyval](https://github.com/jakearchibald/idb-keyval#readme) | 6.3.0 | Apache-2.0 |
| [ieee754](https://github.com/feross/ieee754#readme) | 1.2.1 | BSD-3-Clause |
| [imapflow](https://imapflow.com/) | 2.16.0 | MIT |
| [ip-address](https://github.com/beaugunderson/ip-address#readme) | 10.7.8 | MIT |
| [ipaddr.js](https://github.com/whitequark/ipaddr.js#readme) | 2.5.0 | MIT |
| [is-fullwidth-code-point](https://github.com/sindresorhus/is-fullwidth-code-point#readme) | 3.0.0 | MIT |
| [is-url](https://github.com/segmentio/is-url#readme) | 1.2.4 | MIT |
| [iterare](https://github.com/felixfbecker/iterare#readme) | 1.2.1 | ISC |
| [jose](https://github.com/panva/jose) | 6.3.1 | MIT |
| [js-tokens](https://github.com/lydell/js-tokens#readme) | 4.0.0 | MIT |
| [js-yaml](https://github.com/nodeca/js-yaml#readme) | 5.5.1 | MIT |
| [jsesc](https://mths.be/jsesc) | 3.1.0 | MIT |
| [json-schema-ref-resolver](https://github.com/fastify/json-schema-ref-resolver#readme) | 3.0.1 | MIT |
| [json-schema-traverse](https://github.com/epoberezkin/json-schema-traverse#readme) | 1.1.0 | MIT |
| [json5](http://json5.org/) | 2.2.3 | MIT |
| [kysely](https://kysely.dev) | 0.29.10 | MIT |
| [libbase64](https://github.com/nodemailer/libbase64) | 1.4.1 | MIT |
| [libmime](https://github.com/nodemailer/libmime) | 5.6.6 | MIT |
| [libqp](https://github.com/nodemailer/libqp) | 3.0.2 | MIT |
| [light-my-request](https://github.com/fastify/light-my-request#readme) | 6.8.4 | BSD-3-Clause |
| [linkify-it](https://github.com/markdown-it/linkify-it#readme) | 6.1.3 | MIT |
| [locate-path](https://github.com/sindresorhus/locate-path#readme) | 5.0.0 | MIT |
| [lru-cache](https://github.com/isaacs/node-lru-cache#readme) | 5.1.1 | ISC |
| [lucide-react](https://lucide.dev) | 1.98.0 | ISC |
| [luxon](https://github.com/moment/luxon#readme) | 3.7.2 | MIT |
| [mailparser](https://github.com/nodemailer/mailparser#readme) | 3.15.17 | MIT |
| [mime-db](https://github.com/jshttp/mime-db#readme) | 1.54.0 | MIT |
| [mime-types](https://github.com/jshttp/mime-types#readme) | 3.0.2 | MIT |
| [ms](https://github.com/vercel/ms#readme) | 2.1.3 | MIT |
| [nanoid](https://github.com/ai/nanoid#readme) | 3.3.20 | MIT |
| [next](https://nextjs.org) | 16.5.3 | MIT |
| [node-fetch](https://github.com/bitinn/node-fetch) | 2.7.0 | MIT |
| [node-releases](https://github.com/chicoxyzzy/node-releases#readme) | 2.0.72 | MIT |
| [nodemailer](https://nodemailer.com/) | 11.4.1 | MIT-0 |
| [non-error](https://github.com/sindresorhus/non-error#readme) | 0.1.0 | MIT |
| [oauth4webapi](https://github.com/panva/oauth4webapi) | 3.8.9 | MIT |
| [on-exit-leak-free](https://github.com/mcollina/on-exit-or-gc#readme) | 2.1.2 | MIT |
| [opencollective-postinstall](https://github.com/opencollective/opencollective-postinstall#readme) | 2.0.3 | MIT |
| [openid-client](https://github.com/panva/openid-client) | 6.9.1 | MIT |
| [p-limit](https://github.com/sindresorhus/p-limit#readme) | 2.3.0 | MIT |
| [p-locate](https://github.com/sindresorhus/p-locate#readme) | 4.1.0 | MIT |
| [p-try](https://github.com/sindresorhus/p-try#readme) | 2.2.0 | MIT |
| [pako](https://github.com/nodeca/pako) | 1.0.11 | (MIT AND Zlib) |
| [path-exists](https://github.com/sindresorhus/path-exists#readme) | 4.0.0 | MIT |
| [path-to-regexp](https://github.com/pillarjs/path-to-regexp#readme) | 8.4.2 | MIT |
| [path-to-regexp](https://github.com/pillarjs/path-to-regexp#readme) | 9.0.1 | MIT |
| [pdf-lib](https://pdf-lib.js.org) | 1.17.1 | MIT |
| [pdfjs-dist](https://mozilla.github.io/pdf.js/) | 6.5.438 | Apache-2.0 |
| [pg](https://github.com/brianc/node-postgres) | 8.23.1 | MIT |
| [pg-boss](https://pgboss.io) | 12.44.0 | MIT |
| [pg-cloudflare](https://github.com/brianc/node-postgres#readme) | 1.4.1 | MIT |
| [pg-connection-string](https://github.com/brianc/node-postgres/tree/master/packages/pg-connection-string) | 2.14.1 | MIT |
| [pg-int8](https://github.com/charmander/pg-int8#readme) | 1.0.1 | ISC |
| [pg-pool](https://github.com/brianc/node-postgres/tree/master/packages/pg-pool#readme) | 3.14.0 | MIT |
| [pg-protocol](https://github.com/brianc/node-postgres#readme) | 1.16.1 | MIT |
| [pg-types](https://github.com/brianc/node-pg-types) | 2.2.0 | MIT |
| [pgpass](https://github.com/hoegaarden/pgpass#readme) | 1.0.5 | MIT |
| [picocolors](https://github.com/alexeyraspopov/picocolors#readme) | 1.1.1 | ISC |
| [pino](https://getpino.io) | 10.3.1 | MIT |
| [pino](https://getpino.io) | 10.4.0 | MIT |
| [pino-abstract-transport](https://github.com/pinojs/pino-abstract-transport#readme) | 3.0.0 | MIT |
| [pino-std-serializers](https://github.com/pinojs/pino-std-serializers#readme) | 7.1.0 | MIT |
| [pngjs](https://github.com/lukeapage/pngjs) | 5.0.0 | MIT |
| [postcss](https://postcss.org/) | 8.5.23 | MIT |
| [postgres-array](https://github.com/bendrucker/postgres-array#readme) | 2.0.0 | MIT |
| [postgres-bytea](https://github.com/bendrucker/postgres-bytea#readme) | 1.0.1 | MIT |
| [postgres-date](https://github.com/bendrucker/postgres-date#readme) | 1.0.7 | MIT |
| [postgres-interval](https://github.com/bendrucker/postgres-interval#readme) | 1.2.0 | MIT |
| [process-warning](https://github.com/fastify/fastify-warning#readme) | 5.1.1 | MIT |
| [punycode.js](https://mths.be/punycode) | 2.3.1 | MIT |
| [qrcode](http://github.com/soldair/node-qrcode) | 1.5.4 | MIT |
| [quick-format-unescaped](https://github.com/davidmarkclements/quick-format#readme) | 4.0.4 | MIT |
| [react](https://react.dev/) | 19.3.1 | MIT |
| [react-day-picker](https://daypicker.dev) | 10.0.3 | MIT |
| [react-dom](https://react.dev/) | 19.3.1 | MIT |
| [real-require](https://github.com/pinojs/real-require) | 0.2.0 | MIT |
| [real-require](https://github.com/pinojs/real-require) | 1.0.0 | MIT |
| [reflect-metadata](http://rbuckton.github.io/reflect-metadata) | 0.2.2 | Apache-2.0 |
| [regenerator-runtime](https://github.com/facebook/regenerator/tree/main#readme) | 0.13.11 | MIT |
| [require-directory](https://github.com/troygoode/node-require-directory/) | 2.1.1 | MIT |
| [require-from-string](https://github.com/floatdrop/require-from-string#readme) | 2.0.2 | MIT |
| [require-main-filename](https://github.com/yargs/require-main-filename#readme) | 2.0.0 | ISC |
| [reselect](https://github.com/reduxjs/reselect#readme) | 5.4.0 | MIT |
| [ret](https://github.com/fent/ret.js#readme) | 0.5.1 | MIT |
| [reusify](https://github.com/mcollina/reusify#readme) | 1.1.0 | MIT |
| [rfdc](https://github.com/davidmarkclements/rfdc#readme) | 1.4.1 | MIT |
| [rrule-temporal](https://ggaabe.github.io/rrule-temporal/) | 2.4.0 | MIT |
| [rxjs](https://rxjs.dev) | 7.8.2 | Apache-2.0 |
| [safe-regex2](https://github.com/fastify/safe-regex2) | 5.1.2 | MIT |
| [safe-stable-stringify](https://github.com/BridgeAR/safe-stable-stringify#readme) | 2.5.0 | MIT |
| [safer-buffer](https://github.com/ChALkeR/safer-buffer#readme) | 2.1.2 | MIT |
| [sax](https://github.com/isaacs/sax-js#readme) | 2.0.1 | BlueOak-1.0.0 |
| [scheduler](https://react.dev/) | 0.28.0 | MIT |
| [secure-json-parse](https://github.com/fastify/secure-json-parse#readme) | 4.1.1 | BSD-3-Clause |
| [semver](https://github.com/npm/node-semver#readme) | 6.3.2 | ISC |
| [semver](https://github.com/npm/node-semver#readme) | 7.8.6 | ISC |
| [serialize-error](https://github.com/sindresorhus/serialize-error#readme) | 13.1.0 | MIT |
| [set-blocking](https://github.com/yargs/set-blocking#readme) | 2.0.0 | ISC |
| [set-cookie-parser](https://github.com/nfriedly/set-cookie-parser) | 4.1.1 | MIT |
| [sharp](https://sharp.pixelplumbing.com) | 0.35.6 | Apache-2.0 |
| [smart-buffer](https://github.com/JoshGlazebrook/smart-buffer/) | 4.2.0 | MIT |
| [socks](https://github.com/JoshGlazebrook/socks/) | 2.8.11 | MIT |
| [sonic-boom](https://github.com/pinojs/sonic-boom#readme) | 4.2.1 | MIT |
| [source-map-js](https://github.com/7rulnik/source-map-js) | 1.3.0 | BSD-3-Clause |
| [split2](https://github.com/mcollina/split2#readme) | 4.2.0 | ISC |
| [string-width](https://github.com/sindresorhus/string-width#readme) | 4.2.3 | MIT |
| [strip-ansi](https://github.com/chalk/strip-ansi#readme) | 6.0.1 | MIT |
| [strtok3](https://github.com/Borewit/strtok3#readme) | 10.11.0 | MIT |
| [styled-jsx](https://github.com/vercel/styled-jsx#readme) | 5.1.6 | MIT |
| [supports-color](https://github.com/chalk/supports-color#readme) | 7.2.0 | MIT |
| [swagger-ui-dist](https://github.com/swagger-api/swagger-ui#readme) | 5.36.0 | Apache-2.0 |
| [tagged-tag](https://github.com/sindresorhus/tagged-tag#readme) | 1.0.0 | MIT |
| [temporal-spec](https://github.com/fullcalendar/temporal-polyfill#readme) | 1.0.1 | Apache-2.0 |
| [tesseract.js](https://github.com/naptha/tesseract.js) | 7.0.0 | Apache-2.0 |
| [tesseract.js-core](https://github.com/naptha/tesseract.js-core) | 7.0.0 | Apache-2.0 |
| [thread-stream](https://github.com/mcollina/thread-stream#readme) | 4.2.1 | MIT |
| [tlds](https://github.com/stephenmathieson/node-tlds#readme) | 1.261.0 | MIT |
| [toad-cache](https://github.com/kibertoad/toad-cache) | 3.7.4 | MIT |
| [token-types](https://github.com/Borewit/token-types#readme) | 6.2.2 | MIT |
| [tr46](https://github.com/Sebmaster/tr46.js#readme) | 0.0.3 | MIT |
| [tslib](https://www.typescriptlang.org/) | 1.14.1 | 0BSD |
| [tslib](https://www.typescriptlang.org/) | 2.9.1 | 0BSD |
| [type-fest](https://github.com/sindresorhus/type-fest#readme) | 5.10.0 | (MIT OR CC0-1.0) |
| [typescript](https://www.typescriptlang.org/) | 6.0.3 | Apache-2.0 |
| [uc.micro](https://github.com/markdown-it/uc.micro#readme) | 3.0.0 | MIT |
| [uid](https://github.com/lukeed/uid#readme) | 2.0.2 | MIT |
| [uint8array-extras](https://github.com/sindresorhus/uint8array-extras#readme) | 1.6.0 | MIT |
| [undici-types](https://undici.nodejs.org) | 7.24.6 | MIT |
| [update-browserslist-db](https://github.com/browserslist/update-db#readme) | 1.4.1 | MIT |
| [use-sync-external-store](https://github.com/react/react#readme) | 1.7.0 | MIT |
| [utif2](https://github.com/photopea/UTIF.js) | 4.1.0 | MIT |
| [wasm-feature-detect](https://github.com/GoogleChromeLabs/wasm-feature-detect#readme) | 1.10.1 | Apache-2.0 |
| [webidl-conversions](https://github.com/jsdom/webidl-conversions#readme) | 3.0.1 | BSD-2-Clause |
| [whatwg-url](https://github.com/jsdom/whatwg-url#readme) | 5.0.0 | MIT |
| [which-module](https://github.com/nexdrew/which-module#readme) | 2.0.1 | ISC |
| [wrap-ansi](https://github.com/chalk/wrap-ansi#readme) | 6.2.0 | MIT |
| [xml-crypto](https://github.com/node-saml/xml-crypto#readme) | 6.4.0 | MIT |
| [xml-encryption](https://github.com/auth0/node-xml-encryption#readme) | 3.1.0 | MIT |
| [xml2js](https://github.com/Leonidas-from-XIV/node-xml2js) | 0.6.2 | MIT |
| [xmlbuilder](http://github.com/oozcitak/xmlbuilder-js) | 11.0.1 | MIT |
| [xmlbuilder](http://github.com/oozcitak/xmlbuilder-js) | 15.1.1 | MIT |
| [xpath](https://github.com/goto100/xpath#readme) | 0.0.32 | MIT |
| [xpath](https://github.com/goto100/xpath#readme) | 0.0.33 | MIT |
| [xpath](https://github.com/goto100/xpath#readme) | 0.0.35 | MIT |
| [xtend](https://github.com/Raynos/xtend) | 4.0.2 | MIT |
| [y18n](https://github.com/yargs/y18n) | 4.0.3 | ISC |
| [yallist](https://github.com/isaacs/yallist#readme) | 3.1.1 | ISC |
| [yargs](https://yargs.js.org/) | 15.4.1 | MIT |
| [yargs-parser](https://github.com/yargs/yargs-parser#readme) | 18.1.3 | ISC |
| [zlibjs](https://github.com/imaya/zlib.js) | 0.3.1 | MIT |
| [zod](https://zod.dev) | 4.6.7 | MIT |

## Notices

### es-toolkit 1.53.2

```
es-toolkit

Parts of the test suite and compatibility layer in es-toolkit/compat are
derived from Lodash (https://github.com/lodash/lodash).

Lodash copyright notice and MIT permission notice:

Copyright OpenJS Foundation and other contributors <https://openjsf.org/>

Based on Underscore.js, copyright Jeremy Ashkenas,
DocumentCloud and Investigative Reporters & Editors <http://underscorejs.org/>

This software consists of voluntary contributions made by many
individuals. For exact contribution history, see the revision history
available at https://github.com/lodash/lodash

The following license applies to all parts of this software except as
documented below:

====

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

### swagger-ui-dist 5.36.0

```
swagger-ui
Copyright 2020-2021 SmartBear Software Inc.
```
