/** Critically damped spring, exact for any frame length. */
export class Spring {
  value = 0;
  speed = 0;
  constructor(stiffness) {
    this.stiffness = stiffness;
  }
  step(target, seconds) {
    const offset = this.value - target;
    const push = (this.speed + this.stiffness * offset) * seconds;
    const fade = Math.exp(-this.stiffness * seconds);
    this.value = target + (offset + push) * fade;
    this.speed = (this.speed - this.stiffness * push) * fade;
    return this.value;
  }
  moving(target) {
    return Math.abs(this.value - target) > 0.0005 || Math.abs(this.speed) > 0.0005;
  }
}
