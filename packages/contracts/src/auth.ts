import type { IsoDateTime } from './common';

export type Role = 'ADMIN' | 'SUPERVISOR' | 'OPERATOR';

export interface LoginRequest {
  username: string;
  password: string;
  /** Định danh thiết bị (FR-01 Device identification). Web có thể bỏ trống. */
  deviceId?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  /** Số giây đến khi access token hết hạn. */
  expiresIn: number;
  /** Thời điểm hết hạn tuyệt đối, tiện cho client lên lịch refresh. */
  expiresAt: IsoDateTime;
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  roles: Role[];
  /** Các factory user được phép xem; WS cũng lọc theo danh sách này. */
  factoryIds: string[];
  /** Chỉ có với OPERATOR: các máy được phân công. */
  assignedMachineIds?: string[];
}

export interface LoginResponse extends TokenPair {
  user: UserProfile;
}

export interface RefreshRequest {
  refreshToken: string;
}

/** Refresh token được xoay vòng (rotation): mỗi lần refresh trả về cặp mới. */
export type RefreshResponse = TokenPair;

export interface LogoutRequest {
  refreshToken: string;
}

/** Claims trong access token (JWT). */
export interface AccessTokenClaims {
  sub: string;
  username: string;
  roles: Role[];
  factoryIds: string[];
  deviceId?: string;
  iat: number;
  exp: number;
}
