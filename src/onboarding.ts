import * as vscode from 'vscode';

import { ProfileStore } from './profile';

export const ONBOARDING_DISMISSED_KEY = 'braniac.onboardingDismissed';
const ONBOARDING_OFFERED_KEY = 'braniac.onboardingOffered';
const CHOOSE_TOPICS = 'Choose topics';

export async function offerOnboarding(
  context: vscode.ExtensionContext,
  profiles: ProfileStore,
  chooseTopics: () => Promise<void>,
): Promise<void> {
  if (context.globalState.get<boolean>(ONBOARDING_OFFERED_KEY, false)) {
    return;
  }
  await waitUntilLoaded(profiles);
  if (profiles.profile || context.globalState.get<boolean>(ONBOARDING_DISMISSED_KEY, false)) {
    return;
  }
  await context.globalState.update(ONBOARDING_OFFERED_KEY, true);
  const choice = await vscode.window.showInformationMessage(
    'Braniac: pick the topics you want to learn, and tours and answers will focus on them.',
    CHOOSE_TOPICS,
    'Later',
  );
  if (choice === CHOOSE_TOPICS) {
    await chooseTopics();
  }
}

function waitUntilLoaded(profiles: ProfileStore): Promise<void> {
  return new Promise((resolve) => {
    if (profiles.loaded) {
      resolve();
      return;
    }
    const subscription = profiles.onDidChange(() => {
      subscription.dispose();
      resolve();
    });
  });
}
