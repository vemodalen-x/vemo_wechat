import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const json = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {});
const config = json('project.config.json');
const problems = [];
if (!/^wx[0-9a-f]{16}$/i.test(config.appid ?? '')) problems.push('请配置与云环境绑定的微信 AppID');
const env =
  existsSync('miniprogram/config.local.ts') &&
  readFileSync('miniprogram/config.local.ts', 'utf8').match(/CLOUD_ENV\s*=\s*['"]([\w-]+)['"]/u)?.[1];
if (!env || env === 'your-cloudbase-env-id')
  problems.push('请在 miniprogram/config.local.ts 填写真正的 CloudBase 环境 ID');
if (!existsSync('miniprogram/app.js') || !existsSync('cloudfunctions/mealmeet/index.js'))
  problems.push('请先运行 npm run build');
else if (env) {
  let builtEnv;
  runInNewContext(readFileSync('miniprogram/app.js', 'utf8'), {
    App(app) {
      app.onLaunch();
    },
    wx: {
      cloud: {
        init(options) {
          builtEnv = options.env;
        },
      },
    },
  });
  if (builtEnv !== env) problems.push('已构建客户端的环境与配置不符，请重新构建');
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else console.log('本地发布配置格式与构建一致。请在开发者工具验证云端授权及真机流程。');
