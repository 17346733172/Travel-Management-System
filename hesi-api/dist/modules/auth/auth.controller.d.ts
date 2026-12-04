import { AuthUserPayload } from '../../common/decorators/current-user.decorator';
import { AuthService } from './auth.service';
import { LoginDto, SwitchDemoDto } from './dto/login.dto';
export declare class AuthController {
    private readonly authService;
    constructor(authService: AuthService);
    login(dto: LoginDto): Promise<{
        accessToken: string;
        user: any;
    }>;
    getDemoAccounts(): Promise<{
        title: string;
        id: string;
        name: string;
        username: string;
        department: string;
        role: import(".prisma/client").$Enums.UserRole;
    }[]>;
    switchDemo(dto: SwitchDemoDto): Promise<{
        accessToken: string;
        user: any;
    }>;
    me(user: AuthUserPayload): Promise<any>;
}
