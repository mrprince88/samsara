import { codegenNativeComponent, type ColorValue, type HostComponent, type ViewProps } from 'react-native';

export interface NativeProps extends ViewProps {
  tint?: ColorValue;
}

/** Moves along with the voice that reads aloud. */
export default codegenNativeComponent<NativeProps>('SamsaraSound') as HostComponent<NativeProps>;
