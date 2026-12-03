// 衣柜排序：2026-12-02 起和筛选一起跟随账号（见 viewPreference.ts）；服务端按所选顺序分页，所以翻页时顺序一致。
export const SORT_OPTIONS = [
  { value: 'updated', label: '最近更新' },
  { value: 'created', label: '最近添加' },
  { value: 'created_asc', label: '最早添加' },
  { value: 'favorite', label: '收藏优先' },
  { value: 'category', label: '按品类' },
  { value: 'color', label: '按颜色' },
  { value: 'name', label: '按名称' },
] as const
export const DEFAULT_SORT = 'updated'
export const sortLabel = (value: string) => SORT_OPTIONS.find(option => option.value === value)?.label || '最近更新'
