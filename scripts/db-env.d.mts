export function getDataRoot(env?: NodeJS.ProcessEnv): string;
export function getEnvFile(env?: NodeJS.ProcessEnv): string;
export function readDbEnv(env?: NodeJS.ProcessEnv): Record<string, string>;
export function readFeishuEnv(env?: NodeJS.ProcessEnv): Record<string, string>;
export function readSystemIdentifier(env?: NodeJS.ProcessEnv): string | null;
