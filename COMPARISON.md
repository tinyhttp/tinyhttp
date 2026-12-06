# Comparison

Below there is a table comparing tinyhttp, [Express](https://expressjs.com) and
[polka](https://github.com/lukeed/polka).

| criteria                             | tinyhttp | express v5 | polka   |
| ------------------------------------ | -------- | ---------- | ------- |
| Minimum supported Node.js version    | 16.10.0  | 18.0.0     | 6.0.0   |
| Minimum supported ECMAScript version | ES2022   | ES2022     | ES5     |
| `req` / `res` extensions             | ✔️       | ✔️         | ✖️      |
| Test coverage                        | 99%      | 100%       | 100%    |
| Compiled to native ESM               | ✔️       | ✖️         | ✖️      |
| TypeScript support                   | ✔️       | ✖️         | ✖️      |
| Package size (core only)             | 78 kB    | 75 kB      | 24.9 kB |
| Built-in middlewares                 | ✖️       | ✔️         | ✖️      |

For the detailed performance report see
[benchmarks](https://web-frameworks-benchmark.netlify.app/compare?f=polka,tinyhttp,express)
