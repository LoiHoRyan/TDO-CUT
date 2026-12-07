declare module 'msedge-tts' {
  export const OUTPUT_FORMAT: {
    AUDIO_24KHZ_48KBITRATE_MONO_MP3: string;
    [key: string]: string;
  };
  export class MsEdgeTTS {
    setMetadata(voiceName: string, outputFormat: string): Promise<void>;
    toStream(text: string): {
      audioStream: NodeJS.ReadableStream;
    };
  }
}

declare module 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs' {
  export const FilesetResolver: {
    forVisionTasks(wasmBasePath: string): Promise<unknown>;
  };
  export const ImageSegmenter: {
    createFromOptions(fileset: unknown, options: Record<string, unknown>): Promise<unknown>;
  };
}
