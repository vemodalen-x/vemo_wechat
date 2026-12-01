import type { Profile } from '../../shared/contracts';
import { check } from '../errors';
import { profileInput } from '../validation';
import type { ProfileRepository, ContentGuard } from './ports';
export function profileUseCases(profiles: ProfileRepository, moderate: ContentGuard) {
  return {
    login: async (_input: unknown, actor: string) => ({
      userId: actor,
      profile: await profiles.profile(actor),
    }),
    saveProfile: async (input: unknown, actor: string) => {
      const profile = profileInput(input, actor);
      await moderate(actor, `${profile.nickname}\n${profile.bio}`);
      await profiles.saveProfile(actor, profile);
      return profile;
    },
  };
}
export async function requireProfile(profiles: ProfileRepository, actor: string): Promise<Profile> {
  const profile = await profiles.profile(actor);
  check(profile?.nickname, 'PROFILE_REQUIRED', '先告诉大家怎么称呼你吧');
  return profile;
}
