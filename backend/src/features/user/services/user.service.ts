import { unifiedResponse } from 'uni-response';

import { ERROR, SUCCESS } from '../../../constants/messages';
import { UserRepository } from '../repositories/user.repository';
import { RegisterInputTypes } from '../types/user.types';

export class UserService {
  constructor(private readonly userRepository: UserRepository) {}

  async heartbeat() {
    return unifiedResponse(true, 'Ok, From user');
  }

  async register(registerInputObj: RegisterInputTypes) {
    const { email, firstName } = registerInputObj;

    const existingUser = await this.userRepository.findUserByEmail(email);
    if (existingUser) {
      return unifiedResponse(false, ERROR.USER_EXISTS_WITH_EMAIL);
    }
    const newUser = await this.userRepository.createUser({
      email,
      firstName,
    });

    return unifiedResponse(true, SUCCESS.REGISTRATION_SUCCESSFUL, newUser);
  }

  async getProfile(email: string) {
    const user = await this.userRepository.findUserByEmail(email);
    if (!user) {
      return unifiedResponse(false, ERROR.USER_NOT_FOUND);
    }
    return unifiedResponse(true, SUCCESS.USER_FOUND, user);
  }
}
