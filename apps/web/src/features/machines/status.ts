import type { MachineStatus } from '@factory-pulse/contracts';

interface StatusMeta {
  label: string;
  /** Màu chính, dùng cho chấm/tag/timeline. Giữ đồng bộ với styles/_tokens.scss. */
  color: string;
}

export const MACHINE_STATUS_META: Record<MachineStatus, StatusMeta> = {
  RUNNING: { label: 'Đang chạy', color: '#1f9d55' },
  IDLE: { label: 'Chờ', color: '#3b82c4' },
  STOPPED: { label: 'Dừng', color: '#e07b00' },
  MAINTENANCE: { label: 'Bảo trì', color: '#8b5cf6' },
  OFFLINE: { label: 'Mất tín hiệu', color: '#7b8794' },
};
