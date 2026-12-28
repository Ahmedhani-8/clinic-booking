import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export enum PreferenceLanguage {
  AR = 'ar',
  EN = 'en',
}

export enum PreferenceTheme {
  LIGHT = 'light',
  DARK = 'dark',
}

export enum ReminderChannel {
  EMAIL = 'email',
  IN_APP = 'in_app',
  NONE = 'none',
}

@Schema({ timestamps: true })
export class Preference {
  @Prop({ type: Number, required: true, unique: true })
  userId: number;

  @Prop({
    type: String,
    enum: Object.values(PreferenceLanguage),
    required: true,
  })
  language: PreferenceLanguage;

  @Prop({
    type: String,
    enum: Object.values(PreferenceTheme),
    required: true,
  })
  theme: PreferenceTheme;

  @Prop({
    type: String,
    enum: Object.values(ReminderChannel),
    required: true,
  })
  reminderChannel: ReminderChannel;
}

export const PreferenceSchema = SchemaFactory.createForClass(Preference);
