const MANAGED_POST_MEDIA_KEY =
  /^post-media\/[0-9]{4}\/[0-9]{2}\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpe?g|png|webp|heic|gif)$/;

export function isManagedPostMediaKey(
  key: string | undefined,
): key is `post-media/${string}` {
  return key !== undefined && MANAGED_POST_MEDIA_KEY.test(key);
}
