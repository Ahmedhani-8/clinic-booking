import { Appointment } from './entities/appointment.entity.js';
import { AppointmentService } from './entities/appointment-service.entity.js';
import { Doctor } from './entities/doctor.entity.js';
import { DoctorService } from './entities/doctor-service.entity.js';
import { Invoice } from './entities/invoice.entity.js';
import { Leave } from './entities/leave.entity.js';
import { Schedule } from './entities/schedule.entity.js';
import { Service } from './entities/service.entity.js';
import { User } from './entities/user.entity.js';
import { createRuntimeTypeOrmOptions } from './typeorm-options.js';

describe('runtime TypeORM options', () => {
  it('registers every entity without requiring a database connection', () => {
    const options = createRuntimeTypeOrmOptions(
      'postgresql://fake-user:fake-password@localhost:5432/fake-database',
    );

    expect(options.entities).toEqual([
      User,
      Doctor,
      Service,
      DoctorService,
      Schedule,
      Leave,
      Appointment,
      AppointmentService,
      Invoice,
    ]);
    expect(options.entities).toHaveLength(9);
    expect(options.synchronize).toBe(false);
  });
});
