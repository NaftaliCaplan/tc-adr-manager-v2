// Sync object
module.exports = {
	preset: "ts-jest",
	testEnvironment: "jsdom",
	transform: {
		// transform files with ts-jest
		"^.+\\.ts$": "ts-jest",
	},
	// The private local corpus runs only via `npm run test:local` (see src/test/corpus/README.md).
	testPathIgnorePatterns: ["dist", "/src/test/corpus/local-corpus"],
	// VS Code builds downloaded by the smoke test contain modules (e.g. `yaml`) that would shadow ours.
	modulePathIgnorePatterns: ["<rootDir>/.vscode-test/", "<rootDir>/dist-smoke/"],
	globals: {
		"ts-jest": {
			isolatedModules: true,
		},
	},
};
