export interface AuthUserPayload {
    userId: string;
    username: string;
    role: 'EMPLOYEE' | 'MANAGER' | 'FINANCE';
    name: string;
    department: string;
}
export declare const CurrentUser: (...dataOrPipes: unknown[]) => ParameterDecorator;
