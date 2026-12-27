## What and why

<!-- What does this change do, and why is it needed? -->

## Related issue

<!-- Closes #123, or "none" for a small fix. -->

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Refactor or internal change
- [ ] Documentation, copy or promo site

## How this was tested

<!-- Commands you ran, and what you tried by hand (which player, which tour, which editor). -->

## Checklist

- [ ] `npm test` passes
- [ ] `npm run typecheck:stories` and `npm run build-storybook` pass when the tour UI changed
- [ ] `npm run cli:build` passes when `shared/` or `cli/` changed
- [ ] `npm run notices` was run and `ThirdPartyNotices.txt` is committed when dependencies changed
- [ ] `npm run test:e2e` passes (or `npm run test:e2e:server` on Linux), or I explain below why it was not run
- [ ] `cd site && npm run check && npm run build` passes when the promo site changed
- [ ] User-facing copy is updated in every player it applies to
- [ ] No em dashes in new user-facing copy
