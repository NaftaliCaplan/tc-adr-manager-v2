import path from "path";
import fs from "fs";
import alias from "@rollup/plugin-alias";
import commonjs from "@rollup/plugin-commonjs";
import esbuild from "rollup-plugin-esbuild";
import filesize from "rollup-plugin-filesize";
import image from "@rollup/plugin-image";
import json from "@rollup/plugin-json";
import postcss from "rollup-plugin-postcss";
import postcssImport from "postcss-import";
import replace from "@rollup/plugin-replace";
import resolve from "@rollup/plugin-node-resolve";
import requireContext from "rollup-plugin-require-context";
import { terser } from "rollup-plugin-terser";
import vue from "rollup-plugin-vue";
import nodePolyFills from "rollup-plugin-polyfill-node";

const production = !process.env.ROLLUP_WATCH;

const postCssPlugins = [postcssImport()];

/**
 * Writes the source files a page is built from to dist/web-inputs/<page>.json, so the webview tests
 * can tell whether the built page is older than its sources (src/test/webview/bridge.ts).
 */
const listInputs = (name) => ({
	name: "list-inputs",
	generateBundle() {
		// What a watching build watches: the modules, and files plugins read (e.g. Sass partials).
		const files = this.getWatchFiles()
			.map((id) => id.split("?")[0])
			.filter((file) => !file.startsWith("\0") && !file.includes("node_modules") && fs.existsSync(file))
			.map((file) => path.relative(__dirname, file).replace(/\\/g, "/"));
		const dir = path.join(__dirname, "dist", "web-inputs");
		fs.mkdirSync(dir, { recursive: true });
		fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify([...new Set(files)].sort(), null, "\t") + "\n");
	},
});

// Compiles all files in the "web/pages" directory to .js files that will be used to render the different views.
// The compiled files will be stored in the "dist-web" directory.
export default fs.readdirSync(path.join(__dirname, "web", "pages")).map((input) => {
	const name = input.split(".")[0].toLowerCase();
	return {
		input: `web/pages/${input}`,
		output: {
			file: `dist/web/${name}.js`,
			format: "iife",
			name: "app",
			sourcemap: false,
		},
		plugins: [
			vue(),
			commonjs(),
			json(),
			alias({
				entries: [{ find: "@", replacement: __dirname + "/web/" }],
			}),
			image(),
			postcss({ extract: `${name}.css`, plugins: postCssPlugins }),
			requireContext(),
			nodePolyFills(),
			resolve({
				jsnext: true,
				main: true,
				browser: true,
				dedupe: ["vue"],
			}),
			replace({
				"process.env.NODE_ENV": production ? '"production"' : '"development"',
				// Vue's compile-time flags: the components use the Options API; no devtools in the bundle.
				__VUE_OPTIONS_API__: "true",
				__VUE_PROD_DEVTOOLS__: "false",
				preventAssignment: true,
			}),
			esbuild({
				minify: production,
				target: "esnext",
			}),
			production && terser(),
			production && filesize(),
			listInputs(name),
		],
		external: ["vscode"],
		watch: {
			clearScreen: false,
			exclude: ["node_modules/**"],
		},
	};
});
