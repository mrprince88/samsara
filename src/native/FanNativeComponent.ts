import {
  codegenNativeComponent,
  type CodegenTypes,
  type ColorValue,
  type HostComponent,
  type ViewProps,
} from 'react-native';

export interface NativeProps extends ViewProps {
  /** How many books went by. */
  turn?: CodegenTypes.Float;
  /** How far out the first and the second book on either side are. */
  near?: CodegenTypes.Float;
  far?: CodegenTypes.Float;
  /** The books' corners. */
  round?: CodegenTypes.Float;
  /** Lies over the books that aren't in front. */
  shade?: ColorValue;
  shadow?: ColorValue;
}

/** Shows the books it holds as a hand of cards. */
export default codegenNativeComponent<NativeProps>('SamsaraFan') as HostComponent<NativeProps>;
