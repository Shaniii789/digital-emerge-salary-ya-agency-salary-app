export interface CapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  bundledWebRuntime: boolean;
  server?: {
    androidScheme?: string;
    cleartext?: boolean;
  };
}

const config: CapacitorConfig = {
  appId: 'com.digitalemerge.salary',
  appName: 'Digital Emerge Salary',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
};

export default config;
