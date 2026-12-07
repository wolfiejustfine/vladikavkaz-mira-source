import RAPIER from '@dimforge/rapier3d-compat';

export const SPAWN = { x: 0, y: 0.9, z: 32 };
export const FIXED_STEP = 1 / 60;
export const EYE_OFFSET = 0.76;
export interface Position { x: number; y: number; z: number }

export interface MoveInput {
  forward: number;
  right: number;
  sprint: boolean;
  yaw: number;
}

/** A metre-scale capsule controller; independent of the scene's visual geometry. */
export class Player {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly previous: Position;
  readonly current: Position;
  readonly spawn: Position;
  private controller: RAPIER.KinematicCharacterController;
  private world: RAPIER.World;
  private velocity = { x: 0, y: 0, z: 0 };
  private tramCollider: RAPIER.Collider | null = null;

  constructor(world: RAPIER.World, spawn: Position = SPAWN) {
    this.world = world;
    this.spawn = { ...spawn };
    this.previous = { ...spawn };
    this.current = { ...spawn };
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z),
    );
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.32), this.body);
    this.controller = world.createCharacterController(0.02);
    this.controller.enableAutostep(0.28, 0.2, false);
    this.controller.enableSnapToGround(0.25);
    this.controller.setMaxSlopeClimbAngle(Math.PI / 4);
    this.controller.setMinSlopeSlideAngle(Math.PI / 3);
    // Initialize the query structures before the first character movement.
    world.step();
  }

  /** Allow escaping a close tram contact without disabling other collisions. */
  setTramCollider(collider: RAPIER.Collider): void { this.tramCollider = collider; }

  step(input: MoveInput): void {
    Object.assign(this.previous, this.current);
    const length = Math.hypot(input.forward, input.right);
    const factor = length > 1 ? 1 / length : 1;
    const speed = input.sprint ? 7 : 4.2;
    const forward = input.forward * factor * speed;
    const right = input.right * factor * speed;
    const targetX = -Math.sin(input.yaw) * forward + Math.cos(input.yaw) * right;
    const targetZ = -Math.cos(input.yaw) * forward - Math.sin(input.yaw) * right;
    const smoothing = 1 - Math.exp(-16 * FIXED_STEP);
    this.velocity.x += (targetX - this.velocity.x) * smoothing;
    this.velocity.z += (targetZ - this.velocity.z) * smoothing;
    this.velocity.y = Math.max(this.velocity.y - 18 * FIXED_STEP, -30);

    const tram = this.tramCollider;
    const contact = tram?.isEnabled() ? this.collider.contactCollider(tram, .2) : null;
    // Rapier can report zero movement in every direction when a capsule is
    // slightly inside its controller offset at a kinematic wall. Ignore only
    // that wall while moving away or along its contact plane; keep all other
    // colliders active, and never ignore the tram while moving into it.
    let separating = false;
    if (contact && contact.distance <= .2 && length > 0) {
      const nx = contact.normal1.x, nz = contact.normal1.z, normalLengthSq = nx * nx + nz * nz;
      if (normalLengthSq > .25 && targetX * nx + targetZ * nz <= .001) {
        // Remove residual velocity into the wall when the input changes from
        // pushing against it to sliding along it or backing away.
        const inward = (this.velocity.x * nx + this.velocity.z * nz) / normalLengthSq;
        if (inward > 0) { this.velocity.x -= nx * inward; this.velocity.z -= nz * inward; }
        separating = true;
      }
    }
    this.controller.computeColliderMovement(this.collider, {
      x: this.velocity.x * FIXED_STEP,
      y: this.velocity.y * FIXED_STEP,
      z: this.velocity.z * FIXED_STEP,
    }, undefined, undefined, separating ? collider => collider.handle !== tram!.handle : undefined);
    const movement = this.controller.computedMovement();
    const position = this.body.translation();
    this.body.setNextKinematicTranslation({
      x: position.x + movement.x,
      y: position.y + movement.y,
      z: position.z + movement.z,
    });
    if (this.controller.computedGrounded()) this.velocity.y = 0;
    this.world.step();
    Object.assign(this.current, this.body.translation());
    if (this.current.y < -10 || !Number.isFinite(this.current.y)) this.reset();
  }

  stop(): void {
    this.velocity.x = 0;
    this.velocity.z = 0;
    Object.assign(this.previous, this.current);
  }

  reset(): void {
    this.teleport(this.spawn);
  }

  teleport(position: Position): void {
    this.velocity = { x: 0, y: 0, z: 0 };
    this.body.setTranslation(position, true);
    this.body.setNextKinematicTranslation(position);
    Object.assign(this.previous, position);
    Object.assign(this.current, position);
  }

  get grounded(): boolean {
    return this.controller.computedGrounded();
  }
}

