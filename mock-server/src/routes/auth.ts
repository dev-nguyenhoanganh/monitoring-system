import { randomBytes } from 'node:crypto';
import type {
  LoginRequest,
  LoginResponse,
  LogoutRequest,
  RefreshRequest,
  RefreshResponse,
  TokenPair,
  UserProfile,
} from '@factory-pulse/contracts';
import { signJwt } from '../auth/jwt';
import { verifyPassword } from '../auth/password';
import { config } from '../config';
import type { UserRecord } from '../domain/store';
import { HttpError, requireBody, requireString, type Router } from '../http/router';
import type { Deps } from './deps';

export function toProfile(user: UserRecord): UserProfile {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    roles: user.roles,
    factoryIds: user.factoryIds,
    ...(user.assignedMachineIds ? { assignedMachineIds: user.assignedMachineIds } : {}),
  };
}

function issueTokens({ store }: Deps, user: UserRecord, deviceId?: string): TokenPair {
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = nowSec + config.accessTokenTtlSec;
  const accessToken = signJwt(
    { sub: user.id, username: user.username, roles: user.roles, factoryIds: user.factoryIds, ...(deviceId ? { deviceId } : {}), iat: nowSec, exp },
    config.jwtSecret,
  );
  const refreshToken = randomBytes(32).toString('base64url');
  store.refreshTokens.set(refreshToken, {
    token: refreshToken,
    userId: user.id,
    ...(deviceId ? { deviceId } : {}),
    expiresAt: Date.now() + config.refreshTokenTtlSec * 1000,
  });
  return {
    accessToken,
    refreshToken,
    tokenType: 'Bearer',
    expiresIn: config.accessTokenTtlSec,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function registerAuthRoutes(router: Router, deps: Deps): void {
  const { store } = deps;

  router.on('POST', '/auth/login', { auth: false }, ({ body }): LoginResponse => {
    const input = requireBody<LoginRequest>(body);
    const username = requireString(input.username, 'username');
    const password = requireString(input.password, 'password');
    if (input.deviceId !== undefined && (typeof input.deviceId !== 'string' || input.deviceId.length > 100)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'deviceId phải là chuỗi', { deviceId: 'invalid' });
    }
    const user = store.findUserByUsername(username);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Sai username hoặc password');
    }
    return { ...issueTokens(deps, user, input.deviceId), user: toProfile(user) };
  });

  router.on('POST', '/auth/refresh', { auth: false }, ({ body }): RefreshResponse => {
    const input = requireBody<RefreshRequest>(body);
    const token = requireString(input.refreshToken, 'refreshToken');
    const record = store.refreshTokens.get(token);
    // Rotation: token cũ bị xoá ngay → dùng lại refresh token cũ sẽ bị từ chối.
    store.refreshTokens.delete(token);
    if (!record || record.expiresAt <= Date.now()) {
      throw new HttpError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token không hợp lệ hoặc đã hết hạn, cần đăng nhập lại');
    }
    const user = store.users.get(record.userId);
    if (!user) throw new HttpError(401, 'INVALID_REFRESH_TOKEN', 'User không còn tồn tại');
    return issueTokens(deps, user, record.deviceId);
  });

  router.on('POST', '/auth/logout', { auth: true }, ({ body }) => {
    const input = requireBody<LogoutRequest>(body ?? {});
    if (typeof input.refreshToken === 'string') store.refreshTokens.delete(input.refreshToken);
    return undefined;
  });

  router.on('GET', '/auth/me', { auth: true }, ({ user }): UserProfile => {
    const record = store.users.get(user.sub);
    if (!record) throw new HttpError(401, 'UNAUTHENTICATED', 'User không còn tồn tại');
    return toProfile(record);
  });
}
