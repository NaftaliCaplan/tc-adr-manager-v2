// Sync object
module.exports = {
	preset: "ts-jest",
	testEnvironment: "jsdom",
	transform: {
		// transform files with ts-jest
		"^.+\\.(js|ts)$": "ts-jest",
	},
	// The private local corpus runs only via `npm run test:local` (see src/test/corpus/README.md).
	testPathIgnorePatterns: ["dist", "/src/test/corpus/local-corpus"],
	// VS Code builds downloaded by the smoke test contain modules (e.g. `yaml`) that would shadow ours.
	modulePathIgnorePatterns: ["<rootDir>/.vscode-test/", "<rootDir>/dist-smoke/"],
	transformIgnorePatterns: ["node_modules/(?!antlr4)"],
	globals: {
		"ts-jest": {
			tsconfig: {
				// allow js in typescript
				allowJs: true,
			},
			isolatedModules: true,
		},
	},
};
