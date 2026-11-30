import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Optional JWT guard for endpoints supporting both guest and authenticated access.
 * - No Authorization header: allows request through with `request.user = undefined`.
 * - Authorization header present: validates JWT so expired/invalid tokens fail with 401
 *   and trigger client refresh-token rotation.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  override canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{
      headers?: Record<string, string | string[] | undefined>;
    }>();
    const authHeader = request?.headers?.authorization;
    if (!authHeader) {
      return true;
    }
    return super.canActivate(context);
  }
}
