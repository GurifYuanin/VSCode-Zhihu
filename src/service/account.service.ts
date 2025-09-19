
import { ProfileService } from "./profile.service";

export class AccountService {
    private readonly profileService;
    constructor ( profileService: ProfileService ) {
        this.profileService = profileService;
    }

    isAuthenticated() {
        if ( this.profileService ) {
            return this.profileService.profile;
        }

        return false;
    }

}
