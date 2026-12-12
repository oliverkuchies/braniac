import type { CliTheme } from '../shared/cli/theme';
import type { HistoryScope } from '../shared/guideHtml';
import { readJson, writeJson } from './bridge';
import { CLI_STATE_FILE } from './paths';

export type CliState = {
  onboardingDismissed?: boolean;
  historyScope?: HistoryScope;
  historyPage?: number;
  theme?: CliTheme;
};

export async function readCliState(): Promise<CliState> {
  const value = await readJson<CliState>(CLI_STATE_FILE);
  if (value && typeof value === 'object') {
    return value;
  }
  return {};
}

export async function writeCliState(state: CliState): Promise<void> {
  await writeJson(CLI_STATE_FILE, state);
}
