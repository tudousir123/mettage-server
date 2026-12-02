import { NestExpressApplication } from '@nestjs/platform-express';
import type { Request } from 'express';

export function configureMediaBodyParsing(
  app: NestExpressApplication,
  apiPrefix: string,
): void {
  const uploadPath = `/${apiPrefix}/v1/media/local-upload/`.toLowerCase();
  const shouldParse = (req: Request, contentType: string) =>
    !(req.method === 'PUT' && req.path.toLowerCase().startsWith(uploadPath)) &&
    req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() ===
      contentType;

  const isWalk = (req: Request) =>
    req.method === 'POST' &&
    req.path.toLowerCase().replace(/\/$/, '') ===
      `/${apiPrefix}/v1/walks`.toLowerCase();
  app.useBodyParser('json', {
    limit: '2mb',
    type: (req: Request) => isWalk(req) && shouldParse(req, 'application/json'),
  });
  app.useBodyParser('json', {
    type: (req: Request) =>
      !isWalk(req) && shouldParse(req, 'application/json'),
  });
  app.useBodyParser('urlencoded', {
    extended: true,
    type: (req: Request) =>
      shouldParse(req, 'application/x-www-form-urlencoded'),
  });
}
