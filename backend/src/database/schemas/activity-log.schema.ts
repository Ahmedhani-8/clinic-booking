import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';

@Schema({ timestamps: true })
export class ActivityLog {
  @Prop({ type: Number, required: true })
  userId: number;

  @Prop({ type: String, required: true })
  action: string;

  @Prop({ type: String, required: true })
  entity: string;

  @Prop({ type: String, required: true })
  entityId: string;

  @Prop({ type: MongooseSchema.Types.Mixed, default: () => ({}) })
  metadata: Record<string, unknown>;
}

export const ActivityLogSchema = SchemaFactory.createForClass(ActivityLog);
