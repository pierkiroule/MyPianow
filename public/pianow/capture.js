class PianowPCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.blocks = [];
    this.size = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (input?.length) {
      this.blocks.push(input.map((x) => new Float32Array(x)));
      this.size += input[0].length;
      if (this.size >= 1024) {
        const outs = this.blocks[0].map((_, c) => {
          const b = new Float32Array(this.size);
          let at = 0;
          for (const block of this.blocks) {
            b.set(block[c] || block[0], at);
            at += block[0].length;
          }
          return b;
        });
        this.port.postMessage(
          { channels: outs },
          outs.map((x) => x.buffer),
        );
        this.blocks = [];
        this.size = 0;
      }
    }
    return true;
  }
}
registerProcessor("pianow-pcm", PianowPCM);
