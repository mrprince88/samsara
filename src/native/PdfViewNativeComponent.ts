import { codegenNativeComponent, type CodegenTypes, type HostComponent, type ViewProps } from 'react-native';

type PageEvent = Readonly<{ page: CodegenTypes.Int32; pages: CodegenTypes.Int32 }>;
type FailEvent = Readonly<{ message: string }>;

export interface NativeProps extends ViewProps {
  /** A PDF on the device. */
  uri?: string;
  /** Or pages to fetch as they're reached, as JSON: [address, width, height][]. */
  scans?: string;
  /** Pages count from 1. */
  initialPage?: CodegenTypes.WithDefault<CodegenTypes.Int32, 1>;
  onPageChange?: CodegenTypes.DirectEventHandler<PageEvent>;
  onFail?: CodegenTypes.DirectEventHandler<FailEvent>;
}

export default codegenNativeComponent<NativeProps>('SamsaraPdfView') as HostComponent<NativeProps>;
