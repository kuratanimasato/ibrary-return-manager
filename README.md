# sv

Everything you need to build a Svelte project, powered by [`sv`](https://github.com/sveltejs/cli).

## Creating a project

If you're seeing this, you've probably already done this step. Congrats!

```sh
# create a new project
npx sv create my-app
```

To recreate this project with the same configuration:

```sh
# recreate this project
npx sv@1.7.1 create --template minimal --types ts --add prettier eslint --install npm library-return-manager-svelte
```

## Adding features

Add features to your project with `sv add`:

```sh
npx sv add
```

For example, to add Tailwind CSS:

```sh
npx sv add tailwindcss
```

## Developing

Once you've created a project and installed dependencies with `npm install` (or `pnpm install` or `yarn`), start a development server:

```sh
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

## Building

To create a production version of your app:

```sh
npm run build
```

You can preview the production build with `npm run preview`.

> To deploy your app, you may need to install an [adapter](https://svelte.dev/docs/kit/adapters) for your target environment.

## E2Eテスト

初回は依存関係とテスト用Chromiumを用意します。

```sh
npm ci
npx playwright install chromium
```

```sh
npm run test:e2e
```

Playwrightが本番ビルドとプレビューサーバーの起動・停止を行います。書籍の操作、IndexedDBの移行と保存エラー、ページ分割、PWAのオフライン起動を検証します。失敗時のトレースは `test-results/` に保存されます。
