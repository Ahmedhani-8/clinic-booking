import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1798455846354 implements MigrationInterface {
  name = 'InitialSchema1798455846354';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS btree_gist;`);
    await queryRunner.query(
      `CREATE TABLE "appointment_services" ("appointmentId" integer NOT NULL, "serviceId" integer NOT NULL, "price" numeric(10,2) NOT NULL, CONSTRAINT "CHK_appointment_services_price_nonnegative" CHECK ("price" >= 0), CONSTRAINT "PK_7c31247a60d6eddd6ce2c3f2f1d" PRIMARY KEY ("appointmentId", "serviceId"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_appointment_services_serviceId" ON "appointment_services"  ("serviceId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "services" ("id" SERIAL NOT NULL, "name" character varying NOT NULL, "price" numeric(10,2) NOT NULL, "durationMinutes" integer NOT NULL, CONSTRAINT "CHK_services_duration_positive" CHECK ("durationMinutes" > 0), CONSTRAINT "CHK_services_price_nonnegative" CHECK ("price" >= 0), CONSTRAINT "PK_ba2d347a3168a296416c6c5ccb2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "doctor_services" ("doctorId" integer NOT NULL, "serviceId" integer NOT NULL, CONSTRAINT "PK_5c56cf3263c20fd6de7915972ef" PRIMARY KEY ("doctorId", "serviceId"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_doctor_services_serviceId" ON "doctor_services"  ("serviceId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "doctor_leaves" ("id" SERIAL NOT NULL, "doctorId" integer NOT NULL, "startDate" date NOT NULL, "endDate" date NOT NULL, CONSTRAINT "CHK_doctor_leaves_end_on_or_after_start" CHECK ("endDate" >= "startDate"), CONSTRAINT "PK_cd0ef4ced184a629a4d5dd380ed" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_doctor_leaves_doctorId" ON "doctor_leaves"  ("doctorId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "schedules" ("id" SERIAL NOT NULL, "doctorId" integer NOT NULL, "dayOfWeek" integer NOT NULL, "startTime" TIME NOT NULL, "endTime" TIME NOT NULL, CONSTRAINT "CHK_schedules_end_after_start" CHECK ("endTime" > "startTime"), CONSTRAINT "CHK_schedules_dayOfWeek_range" CHECK ("dayOfWeek" BETWEEN 0 AND 6), CONSTRAINT "PK_7e33fc2ea755a5765e3564e66dd" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_schedules_doctorId" ON "schedules"  ("doctorId") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."users_role_enum" AS ENUM('ADMIN', 'STAFF', 'USER')`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" SERIAL NOT NULL, "name" character varying NOT NULL, "email" character varying NOT NULL, "passwordHash" character varying NOT NULL, "role" "public"."users_role_enum" NOT NULL DEFAULT 'USER', CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "doctors" ("id" SERIAL NOT NULL, "userId" integer NOT NULL, "specialty" character varying NOT NULL, CONSTRAINT "REL_55651e05e46413d510215535ed" UNIQUE ("userId"), CONSTRAINT "PK_8207e7889b50ee3695c2b8154ff" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "invoices" ("id" SERIAL NOT NULL, "appointmentId" integer NOT NULL, "subtotal" numeric(10,2) NOT NULL, "discount" numeric(10,2) NOT NULL, "fees" numeric(10,2) NOT NULL, "total" numeric(10,2) NOT NULL, CONSTRAINT "REL_c38619b9c5659db0a6cef729b3" UNIQUE ("appointmentId"), CONSTRAINT "CHK_invoices_total_nonnegative" CHECK ("total" >= 0), CONSTRAINT "CHK_invoices_fees_nonnegative" CHECK ("fees" >= 0), CONSTRAINT "CHK_invoices_discount_nonnegative" CHECK ("discount" >= 0), CONSTRAINT "CHK_invoices_subtotal_nonnegative" CHECK ("subtotal" >= 0), CONSTRAINT "PK_668cef7c22a427fd822cc1be3ce" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."appointments_status_enum" AS ENUM('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "appointments" ("id" SERIAL NOT NULL, "patientId" integer NOT NULL, "doctorId" integer NOT NULL, "startAt" TIMESTAMP WITH TIME ZONE NOT NULL, "endAt" TIMESTAMP WITH TIME ZONE NOT NULL, "status" "public"."appointments_status_enum" NOT NULL DEFAULT 'PENDING', CONSTRAINT "CHK_appointments_end_after_start" CHECK ("endAt" > "startAt"), CONSTRAINT "PK_4a437a9a27e948726b8bb3e36ad" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD CONSTRAINT "EX_appointments_doctor_time" EXCLUDE USING gist ("doctorId" WITH =, tstzrange("startAt", "endAt") WITH &&) WHERE ("status" <> 'CANCELLED'::"public"."appointments_status_enum")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_appointments_patientId" ON "appointments"  ("patientId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_appointments_doctorId" ON "appointments"  ("doctorId") `,
    );
    await queryRunner.query(
      `ALTER TABLE "appointment_services" ADD CONSTRAINT "FK_0d96cf6582c33fafac115779919" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointment_services" ADD CONSTRAINT "FK_e6c70753e072adbd25ea521c890" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "doctor_services" ADD CONSTRAINT "FK_6653740044b8631cfcaeac70e22" FOREIGN KEY ("doctorId") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "doctor_services" ADD CONSTRAINT "FK_910bd4bd0a8b8245f3f4f7d17ba" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "doctor_leaves" ADD CONSTRAINT "FK_b35f94560f4cc644a05f2083881" FOREIGN KEY ("doctorId") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "schedules" ADD CONSTRAINT "FK_fb7ad28e0dd40050c93fec0b7ca" FOREIGN KEY ("doctorId") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "doctors" ADD CONSTRAINT "FK_55651e05e46413d510215535edf" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD CONSTRAINT "FK_c38619b9c5659db0a6cef729b38" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD CONSTRAINT "FK_13c2e57cb81b44f062ba24df57d" FOREIGN KEY ("patientId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD CONSTRAINT "FK_0c1af27b469cb8dca420c160d65" FOREIGN KEY ("doctorId") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP CONSTRAINT "FK_0c1af27b469cb8dca420c160d65"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP CONSTRAINT "FK_13c2e57cb81b44f062ba24df57d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "FK_c38619b9c5659db0a6cef729b38"`,
    );
    await queryRunner.query(
      `ALTER TABLE "doctors" DROP CONSTRAINT "FK_55651e05e46413d510215535edf"`,
    );
    await queryRunner.query(
      `ALTER TABLE "schedules" DROP CONSTRAINT "FK_fb7ad28e0dd40050c93fec0b7ca"`,
    );
    await queryRunner.query(
      `ALTER TABLE "doctor_leaves" DROP CONSTRAINT "FK_b35f94560f4cc644a05f2083881"`,
    );
    await queryRunner.query(
      `ALTER TABLE "doctor_services" DROP CONSTRAINT "FK_910bd4bd0a8b8245f3f4f7d17ba"`,
    );
    await queryRunner.query(
      `ALTER TABLE "doctor_services" DROP CONSTRAINT "FK_6653740044b8631cfcaeac70e22"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointment_services" DROP CONSTRAINT "FK_e6c70753e072adbd25ea521c890"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointment_services" DROP CONSTRAINT "FK_0d96cf6582c33fafac115779919"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_appointments_doctorId"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_appointments_patientId"`);
    await queryRunner.query(`DROP TABLE "appointments"`);
    await queryRunner.query(`DROP TYPE "public"."appointments_status_enum"`);
    await queryRunner.query(`DROP TABLE "invoices"`);
    await queryRunner.query(`DROP TABLE "doctors"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_schedules_doctorId"`);
    await queryRunner.query(`DROP TABLE "schedules"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_doctor_leaves_doctorId"`);
    await queryRunner.query(`DROP TABLE "doctor_leaves"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_doctor_services_serviceId"`,
    );
    await queryRunner.query(`DROP TABLE "doctor_services"`);
    await queryRunner.query(`DROP TABLE "services"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_appointment_services_serviceId"`,
    );
    await queryRunner.query(`DROP TABLE "appointment_services"`);
    await queryRunner.query(`DROP EXTENSION IF EXISTS btree_gist`);
  }
}
