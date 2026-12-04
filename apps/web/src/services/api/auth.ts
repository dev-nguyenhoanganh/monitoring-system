import type { LoginRequest, LoginResponse, LogoutRequest, UserProfile } from '@factory-pulse/contracts';
import { http } from '../http';

export const authApi = {
  login: (body: LoginRequest) => http.post<LoginResponse>('/auth/login', body, { skipAuth: true }).then((r) => r.data),
  logout: (body: LogoutRequest) => http.post<void>('/auth/logout', body, { ignoreAuthErrors: true }).then(() => undefined),
  me: () => http.get<UserProfile>('/auth/me').then((r) => r.data),
};
