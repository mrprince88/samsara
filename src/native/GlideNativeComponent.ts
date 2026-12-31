import { codegenNativeComponent, type CodegenTypes, type HostComponent, type ViewProps } from 'react-native';

type GlideEvent = Readonly<{ x: CodegenTypes.Double }>;

export interface NativeProps extends ViewProps {
  /** From one stop to the next. */
  step?: CodegenTypes.Float;
  /** Which stop it's at when it first comes on. */
  first?: CodegenTypes.Int32;
  /** One stop for every swipe, however hard it is. */
  single?: boolean;
  onGlide?: CodegenTypes.DirectEventHandler<GlideEvent>;
}

/** Holds a horizontal scroll view, and says where things are that follow it smoothly from stop to stop. */
export default codegenNativeComponent<NativeProps>('SamsaraGlide') as HostComponent<NativeProps>;
