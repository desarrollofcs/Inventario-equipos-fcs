export {
  useAssetLifecycle,
  AssetLifecycleProvider,
  getDaysRemaining,
  calculateWarrantyInfo,
  calculatePolicyInfo,
  getPaymentStatus,
  getAntivirusInfo
} from '../context/AssetLifecycleContext';

export type {
  AssetLifecycleContextType,
  AssetLifecycleSummary,
  EnrichedEquipo,
  WarrantyCalculatedInfo,
  PolicyCalculatedInfo,
  AntivirusCalculatedInfo
} from '../context/AssetLifecycleContext';
