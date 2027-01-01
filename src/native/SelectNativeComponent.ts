import {
  codegenNativeComponent,
  type CodegenTypes,
  type ColorValue,
  type HostComponent,
  type ViewProps,
} from 'react-native';

type ChooseEvent = Readonly<{
  /** Counts what was chosen. Whoever answers says it again, so that an answer that comes too late can be told. */
  time: CodegenTypes.Int32;
  block: CodegenTypes.Int32;
  from: CodegenTypes.Int32;
  lastBlock: CodegenTypes.Int32;
  to: CodegenTypes.Int32;
  /** True if it began with a finger on a word, false if one took a handle. */
  held: boolean;
  /** False when a finger has just chosen its first word, and true once it's lifted. */
  done: boolean;
}>;

type PlaceEvent = Readonly<{
  /** "moving", "here", or "gone" if none of it is on the screen. */
  state: string;
  /** Where it is in the window, with its handles. */
  top: CodegenTypes.Double;
  bottom: CodegenTypes.Double;
}>;

export interface NativeProps extends ViewProps {
  /** False leaves every touch to what's inside. */
  active?: CodegenTypes.WithDefault<boolean, true>;
  /** What's chosen: "time", or "time block from lastBlock to". */
  chosen?: string;
  handle?: ColorValue;
  /** Behind a highlight that's open. */
  wash?: ColorValue;
  /** Over what's being chosen. */
  tint?: ColorValue;
  /** How much of it is covered at the top and at the bottom. A handle that's held there moves the page on. */
  above?: CodegenTypes.Float;
  below?: CodegenTypes.Float;
  onChoose?: CodegenTypes.DirectEventHandler<ChooseEvent>;
  onPlace?: CodegenTypes.DirectEventHandler<PlaceEvent>;
  /** A handle is held against the edge of a page that doesn't scroll any further: 1 for the next one, -1 for the one before. */
  onTurn?: CodegenTypes.DirectEventHandler<Readonly<{ step: CodegenTypes.Int32 }>>;
}

/**
 * Lets words be chosen on the pages in it, with a handle at either end. A paragraph is a text inside a view that has its
 * number for a `nativeID`.
 */
export default codegenNativeComponent<NativeProps>('SamsaraSelect') as HostComponent<NativeProps>;
