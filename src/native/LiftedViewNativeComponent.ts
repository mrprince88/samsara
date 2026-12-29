import { codegenNativeComponent, type HostComponent, type ViewProps } from 'react-native';

export interface NativeProps extends ViewProps {}

/** A view whose `elevation` says which of its neighbours it lies on top of. */
export default codegenNativeComponent<NativeProps>('SamsaraLiftedView') as HostComponent<NativeProps>;
