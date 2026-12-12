import { readJson, writeJson } from './bridge';
import { CLI_STATE_FILE } from './paths';
import type { CliTheme } from '../shared/cli/theme';
import type { HistoryScope } from '../shared/guideHtml';

export type CliState = {
  onboardingDismissed?: boolean;
  historyScope?: HistoryScope;
  historyPage?: number;
  theme?: CliTheme;
};

export async function readCliState(): Promise<CliState> {
  const value = await readJson<CliState>(CLI_STATE_FILE);
  return value && typeof value === 'object' ? value : {};
}

export async function writeCliState(state: CliState): Promise<void> {
  await writeJson(CLI_STATE_FILE, state);
}
