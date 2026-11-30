# Post media storage and access

Upload a post image with `POST /api/v1/media/presign` and `scene: "post"`, then PUT the file to the returned `uploadUrl`. Submit the returned `cdnUrl` as the media item's `value`. Clients can also include `objectKey` as the media item's `key`. Both forms resolve to the same upload record. Each upload belongs to the authenticated user who requested it and can be attached to one post at a time.

The `cdnUrl` response field for post images points to the API. Public posts' images are available without authentication. Private and unattached images require the owner's Bearer token, including when using an image-loading library. The response disables caching so changing the post to private also blocks new unauthenticated requests for a URL issued when the post was public. An image a viewer already saved cannot be revoked.

With OSS, provision a separate **private** `AWS_POST_MEDIA_BUCKET` in the configured region and grant the API credentials PUT and GET on its `post-media/` prefix. Keep that bucket out of public CDN origin and proxy configurations. The API streams post images after checking the current post visibility. `AWS_DEFAULT_S3_BUCKET` and `AWS_S3_CDN_DOMAIN` still apply to existing file uploads and avatars.

Legacy external images on public posts remain valid. To make a legacy post private, re-upload its images through the post media endpoint and replace the old media items in the same update, or remove those items. Private post responses hide legacy photos without an ownership record. If a legacy post was already private or you previously published its images through OSS/CDN, remove the legacy objects or revoke their public access and purge cached copies at the CDN. The API can only enforce access for media it serves.
